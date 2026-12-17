(() => {
  const RELAY_URL = "wss://broker.hivemq.com:8884/mqtt";
  const TOPIC_PREFIX = "mopsx/v1/acc/";
  const ACC_STORAGE_KEY = "mopsx_account_v1";
  const FRIENDS_STORAGE_KEY = "mopsx_friends_v1";
  const SEEN_SHARES_KEY = "mopsx_seen_shares_v1";
  const PROFILE_COLORS = ["#6366f1", "#ec4899", "#10b981", "#f59e0b", "#06b6d4", "#ef4444"];

  const SensitiveHosts = [
    "mail.google.com", "outlook.live.com", "mail.yandex.ru", "mail.ru",
    "web.telegram.org", "vk.com", "discord.com", "online.sberbank.ru",
    "tbank.ru", "alfabank.ru", "vtb.ru", "gosuslugi.ru", "paypal.com",
    "accounts.google.com", "login.live.com", "github.com/settings"
  ];

  const td = new TextDecoder();
  const te = new TextEncoder();

  function bufToB64Url(buf) {
    const bytes = new Uint8Array(buf);
    let bin = "";
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
  }

  function b64UrlToBytes(str) {
    const pad = str.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((str.length + 3) % 4);
    const bin = atob(pad);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  function concatU8(parts) {
    let total = 0;
    for (const p of parts) total += p.length;
    const out = new Uint8Array(total);
    let off = 0;
    for (const p of parts) { out.set(p, off); off += p.length; }
    return out;
  }

  function encodeMqttStr(str) {
    const b = te.encode(String(str));
    const len = new Uint8Array([(b.length >> 8) & 255, b.length & 255]);
    return concatU8([len, b]);
  }

  function encodeVarLen(n) {
    const bytes = [];
    do {
      let d = n % 128;
      n = Math.floor(n / 128);
      if (n > 0) d |= 128;
      bytes.push(d);
    } while (n > 0);
    return new Uint8Array(bytes);
  }

  function buildConnectPacket(clientId, willTopic, willPayload) {
    const hasWill = Boolean(willTopic);
    const flags = hasWill ? (0x02 | 0x04 | 0x20) : 0x02; // clean session + will + will retain (QoS 0)
    const vh = new Uint8Array([0, 4, 77, 81, 84, 84, 4, flags, 0, 28]);
    const parts = [encodeMqttStr(clientId)];
    if (hasWill) {
      parts.push(encodeMqttStr(willTopic));
      parts.push(encodeMqttStr(willPayload));
    }
    const payload = concatU8(parts);
    return concatU8([new Uint8Array([0x10]), encodeVarLen(vh.length + payload.length), vh, payload]);
  }

  function buildPublishPacket(topic, message, retain) {
    const t = encodeMqttStr(topic);
    const m = te.encode(message || "");
    const header = 0x30 | (retain ? 0x01 : 0x00);
    return concatU8([new Uint8Array([header]), encodeVarLen(t.length + m.length), t, m]);
  }

  function buildSubscribePacket(msgId, topics) {
    const vh = new Uint8Array([(msgId >> 8) & 255, msgId & 255]);
    const parts = [];
    for (const tp of topics) {
      parts.push(encodeMqttStr(tp));
      parts.push(new Uint8Array([0]));
    }
    const pl = concatU8(parts);
    return concatU8([new Uint8Array([0x82]), encodeVarLen(vh.length + pl.length), vh, pl]);
  }

  function buildDisconnectPacket() {
    return new Uint8Array([0xE0, 0x00]);
  }

  function buildPingPacket() {
    return new Uint8Array([0xC0, 0x00]);
  }

  async function deriveIdFromPubJwk(pubJwk) {
    const canon = `${pubJwk.x}.${pubJwk.y}`;
    const digest = await crypto.subtle.digest("SHA-256", te.encode(canon));
    const hex = Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, "0")).join("").toUpperCase();
    return `MOPS-${hex.slice(0, 4)}-${hex.slice(4, 8)}`;
  }

  async function generateIdentity(nick, color) {
    const kp = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
    const pub = await crypto.subtle.exportKey("jwk", kp.publicKey);
    const priv = await crypto.subtle.exportKey("jwk", kp.privateKey);
    const id = await deriveIdFromPubJwk(pub);
    return {
      v: 1,
      id,
      nick: nick || `Мопсик #${id.slice(-4)}`,
      color: color || PROFILE_COLORS[parseInt(id.slice(-2), 16) % PROFILE_COLORS.length],
      privacy: "all",
      pub: { kty: pub.kty, crv: pub.crv, x: pub.x, y: pub.y },
      priv
    };
  }

  function canonicalBody(obj) {
    return JSON.stringify({
      type: obj.type || "",
      id: obj.id || "",
      nick: obj.nick || "",
      color: obj.color || "",
      online: !!obj.online,
      privacy: obj.privacy || "",
      site: obj.site || "",
      title: obj.title || "",
      url: obj.url || "",
      shareId: obj.shareId || "",
      to: obj.to || "",
      ts: Number(obj.ts || 0)
    });
  }

  async function signPacket(acc, fields) {
    const payload = { v: 1, ...fields, id: acc.id, pub: acc.pub, ts: Date.now() };
    const key = await crypto.subtle.importKey("jwk", acc.priv, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
    const sigBuf = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, te.encode(canonicalBody(payload)));
    payload.sig = bufToB64Url(sigBuf);
    return payload;
  }

  async function verifyPacket(pkt) {
    if (!pkt || typeof pkt !== "object" || !pkt.id || !pkt.pub || !pkt.sig) return false;
    try {
      const derived = await deriveIdFromPubJwk(pkt.pub);
      if (derived !== pkt.id) return false;
      const pubKey = await crypto.subtle.importKey(
        "jwk",
        { kty: "EC", crv: "P-256", x: pkt.pub.x, y: pkt.pub.y, ext: true },
        { name: "ECDSA", namedCurve: "P-256" },
        false,
        ["verify"]
      );
      return await crypto.subtle.verify(
        { name: "ECDSA", hash: "SHA-256" },
        pubKey,
        b64UrlToBytes(pkt.sig),
        te.encode(canonicalBody(pkt))
      );
    } catch {
      return false;
    }
  }

  function sanitizeActivity(rawTab, privacy, isIncognito) {
    if (privacy === "hidden") return { online: false, site: "", title: "", url: "" };
    if (privacy === "online") return { online: true, site: "", title: "", url: "" };
    if (isIncognito || !rawTab || !rawTab.url) {
      return { online: true, site: "MopsX", title: isIncognito ? "Окно Инкогнито" : "На стартовой", url: "" };
    }
    const uStr = String(rawTab.url);
    if (uStr.startsWith("https://aether.local/newtab")) {
      return { online: true, site: "MopsX", title: "На стартовой странице", url: "" };
    }
    if (uStr.startsWith("https://aether.local/settings")) {
      return { online: true, site: "MopsX", title: "Настраивает браузер", url: "" };
    }
    if (!/^https?:\/\//i.test(uStr)) {
      return { online: true, site: "MopsX", title: "В сети", url: "" };
    }
    try {
      const u = new URL(uStr);
      const host = u.hostname.replace(/^www\./i, "").toLowerCase();
      if (host === "localhost" || host === "127.0.0.1" || host.endsWith(".local")) {
        return { online: true, site: "Локальная страница", title: "", url: "" };
      }
      const lowerFull = `${host}${u.pathname}`.toLowerCase();
      const sensitive = SensitiveHosts.some((s) => host === s || host.endsWith("." + s) || lowerFull.startsWith(s)) ||
        /(login|signin|auth|oauth|token|password|bank|checkout|payment)/i.test(u.pathname + u.search);
      if (privacy === "domain" || sensitive) {
        return {
          online: true,
          site: host,
          title: sensitive ? "Приватная страница" : "",
          url: sensitive ? "" : `${u.origin}/`
        };
      }
      const cleanTitle = String(rawTab.title || host).slice(0, 72);
      return {
        online: true,
        site: host,
        title: cleanTitle,
        url: u.origin + u.pathname
      };
    } catch {
      return { online: true, site: "В сети", title: "", url: "" };
    }
  }

  function createFriendsClient(opts = {}) {
    const relayUrl = opts.relayUrl || RELAY_URL;
    const onChange = typeof opts.onChange === "function" ? opts.onChange : () => {};
    const onNotify = typeof opts.onNotify === "function" ? opts.onNotify : () => {};

    let account = null;
    let friends = {};      // id -> { id, nick, color, online, site, title, url, lastSeen, addedAt, pendingShare }
    let requests = {};     // id -> { id, nick, color, ts, pub, sig }
    let seenShares = {};   // shareId -> ts
    let ws = null;
    let rxBuf = new Uint8Array(0);
    let connState = "offline"; // offline | connecting | online
    let subSeq = 1;
    let pingTimer = 0;
    let reconnTimer = 0;
    let reconnAttempt = 0;
    let pubThrottleTimer = 0;
    let lastPresenceKey = "";
    let curTabSnapshot = { url: "", title: "" };
    let curIncognito = false;
    let destroyed = false;

    function loadLocal() {
      try {
        const rawAcc = localStorage.getItem(ACC_STORAGE_KEY);
        if (rawAcc) account = JSON.parse(rawAcc);
      } catch {}
      try {
        const rawFr = localStorage.getItem(FRIENDS_STORAGE_KEY);
        if (rawFr) friends = JSON.parse(rawFr) || {};
      } catch { friends = {}; }
      try {
        const rawSh = localStorage.getItem(SEEN_SHARES_KEY);
        if (rawSh) seenShares = JSON.parse(rawSh) || {};
      } catch { seenShares = {}; }
    }

    function saveAccount() {
      try { localStorage.setItem(ACC_STORAGE_KEY, JSON.stringify(account)); } catch {}
    }

    function saveFriends() {
      try { localStorage.setItem(FRIENDS_STORAGE_KEY, JSON.stringify(friends)); } catch {}
    }

    function saveSeenShares() {
      try {
        const keys = Object.keys(seenShares).slice(-60);
        const trim = {};
        for (const k of keys) trim[k] = seenShares[k];
        seenShares = trim;
        localStorage.setItem(SEEN_SHARES_KEY, JSON.stringify(seenShares));
      } catch {}
    }

    function sendRaw(bytes) {
      if (ws && ws.readyState === 1) ws.send(bytes);
    }

    function subscribeTopics(list) {
      if (!list.length || !ws || ws.readyState !== 1) return;
      subSeq = (subSeq % 65000) + 1;
      sendRaw(buildSubscribePacket(subSeq, list));
    }

    function subscribeAll() {
      if (!account) return;
      const topics = [
        `${TOPIC_PREFIX}${account.id}/req/+`,
        `${TOPIC_PREFIX}${account.id}/ack/+`,
        `${TOPIC_PREFIX}${account.id}/share`
      ];
      for (const fid of Object.keys(friends)) {
        topics.push(`${TOPIC_PREFIX}${fid}/presence`);
      }
      subscribeTopics(topics);
    }

    async function publishPresence(force = false) {
      if (!account || connState !== "online") return;
      const act = sanitizeActivity(curTabSnapshot, account.privacy || "all", curIncognito);
      const key = `${account.nick}|${account.color}|${account.privacy}|${act.online}|${act.site}|${act.title}|${act.url}`;
      if (!force && key === lastPresenceKey) return;
      lastPresenceKey = key;
      const pkt = await signPacket(account, {
        type: "presence",
        nick: account.nick,
        color: account.color,
        privacy: account.privacy || "all",
        online: act.online,
        site: act.site,
        title: act.title,
        url: act.url
      });
      sendRaw(buildPublishPacket(`${TOPIC_PREFIX}${account.id}/presence`, JSON.stringify(pkt), true));
    }

    async function handleMqttPublish(topic, payloadText) {
      if (!account || !payloadText) return;
      let pkt = null;
      try { pkt = JSON.parse(payloadText); } catch { return; }
      if (!pkt || typeof pkt !== "object" || !pkt.id) return;

      const presSuffix = "/presence";
      if (topic.startsWith(TOPIC_PREFIX) && topic.endsWith(presSuffix)) {
        const fid = topic.slice(TOPIC_PREFIX.length, topic.length - presSuffix.length);
        if (fid !== pkt.id || !friends[fid]) return;
        if (pkt.lwt && pkt.online === false) {
          friends[fid] = {
            ...friends[fid],
            online: false,
            lastSeen: Date.now()
          };
          saveFriends();
          onChange();
          return;
        }
        const ok = await verifyPacket(pkt);
        if (!ok) return;
        const wasOffline = !friends[fid].online;
        friends[fid] = {
          ...friends[fid],
          nick: pkt.nick || friends[fid].nick,
          color: pkt.color || friends[fid].color,
          online: !!pkt.online,
          site: pkt.online ? (pkt.site || "") : friends[fid].site,
          title: pkt.online ? (pkt.title || "") : friends[fid].title,
          url: pkt.online ? (pkt.url || "") : "",
          lastSeen: Number(pkt.ts || Date.now())
        };
        saveFriends();
        onChange();
        if (wasOffline && pkt.online) {
          onNotify({ kind: "friend_online", nick: friends[fid].nick, id: fid });
        }
        return;
      }

      const reqPrefix = `${TOPIC_PREFIX}${account.id}/req/`;
      if (topic.startsWith(reqPrefix)) {
        const sid = topic.slice(reqPrefix.length);
        if (sid !== pkt.id || sid === account.id) return;
        const ok = await verifyPacket(pkt);
        if (!ok) return;
        if (friends[sid]) {
          sendRaw(buildPublishPacket(topic, "", true));
          return;
        }
        if (!requests[sid]) {
          requests[sid] = { id: sid, nick: pkt.nick || sid, color: pkt.color || "#6366f1", ts: pkt.ts || Date.now() };
          onChange();
          onNotify({ kind: "request", nick: requests[sid].nick, id: sid });
        }
        return;
      }

      const ackPrefix = `${TOPIC_PREFIX}${account.id}/ack/`;
      if (topic.startsWith(ackPrefix)) {
        const fid = topic.slice(ackPrefix.length);
        if (fid !== pkt.id || fid === account.id) return;
        const ok = await verifyPacket(pkt);
        if (!ok) return;
        sendRaw(buildPublishPacket(topic, "", true));
        if (!friends[fid]) {
          friends[fid] = {
            id: fid,
            nick: pkt.nick || fid,
            color: pkt.color || "#6366f1",
            online: true,
            site: "В сети",
            title: "",
            url: "",
            lastSeen: Date.now(),
            addedAt: Date.now()
          };
          saveFriends();
          subscribeTopics([`${TOPIC_PREFIX}${fid}/presence`]);
        } else {
          friends[fid].nick = pkt.nick || friends[fid].nick;
          friends[fid].color = pkt.color || friends[fid].color;
          saveFriends();
        }
        onChange();
        onNotify({ kind: "accepted", nick: friends[fid].nick, id: fid });
        return;
      }

      const shareTopic = `${TOPIC_PREFIX}${account.id}/share`;
      if (topic === shareTopic) {
        if (!pkt.shareId || seenShares[pkt.shareId] || !friends[pkt.id]) return;
        const ok = await verifyPacket(pkt);
        if (!ok) return;
        seenShares[pkt.shareId] = Date.now();
        saveSeenShares();
        sendRaw(buildPublishPacket(shareTopic, "", true));
        friends[pkt.id].pendingShare = { url: pkt.url || "", title: pkt.title || pkt.url || "", ts: Date.now() };
        saveFriends();
        onChange();
        onNotify({ kind: "share", nick: friends[pkt.id].nick, id: pkt.id, url: pkt.url, title: pkt.title });
      }
    }

    function drainRxBuffer() {
      while (rxBuf.length >= 2) {
        const byte0 = rxBuf[0];
        const ptype = byte0 >> 4;
        let mul = 1, rem = 0, idx = 1, lenDone = false;
        while (idx < rxBuf.length) {
          const b = rxBuf[idx++];
          rem += (b & 0x7f) * mul;
          mul *= 128;
          if ((b & 0x80) === 0) { lenDone = true; break; }
          if (idx > 5) { rxBuf = new Uint8Array(0); return; }
        }
        if (!lenDone || rxBuf.length < idx + rem) return;
        const body = rxBuf.subarray(idx, idx + rem);
        rxBuf = rxBuf.subarray(idx + rem);

        if (ptype === 2) { // CONNACK
          if (body.length >= 2 && body[1] === 0) {
            connState = "online";
            reconnAttempt = 0;
            subscribeAll();
            publishPresence(true);
            onChange();
          }
        } else if (ptype === 3) { // PUBLISH
          if (body.length >= 2) {
            const qos = (byte0 >> 1) & 0x03;
            const tLen = (body[0] << 8) | body[1];
            let pOff = 2 + tLen;
            const topic = td.decode(body.subarray(2, Math.min(body.length, pOff)));
            if (qos > 0) pOff += 2;
            const msg = pOff <= body.length ? td.decode(body.subarray(pOff)) : "";
            handleMqttPublish(topic, msg);
          }
        }
      }
    }

    function scheduleReconnect() {
      if (destroyed || reconnTimer) return;
      const delay = Math.min(15000, 1500 * Math.pow(1.6, reconnAttempt++));
      reconnTimer = setTimeout(() => {
        reconnTimer = 0;
        connect();
      }, delay);
    }

    function connect() {
      if (destroyed || !account) return;
      if (ws && (ws.readyState === 0 || ws.readyState === 1)) return;
      connState = "connecting";
      rxBuf = new Uint8Array(0);
      onChange();

      try {
        ws = new WebSocket(relayUrl, "mqtt");
        ws.binaryType = "arraybuffer";
      } catch {
        connState = "offline";
        onChange();
        scheduleReconnect();
        return;
      }

      ws.onopen = () => {
        const cid = `mopsx_${account.id.slice(5)}_${Math.random().toString(36).slice(2, 7)}`;
        const willMsg = JSON.stringify({
          v: 1,
          id: account.id,
          nick: account.nick,
          color: account.color,
          online: false,
          lwt: true
        });
        sendRaw(buildConnectPacket(cid, `${TOPIC_PREFIX}${account.id}/presence`, willMsg));
        clearInterval(pingTimer);
        pingTimer = setInterval(() => {
          sendRaw(buildPingPacket());
          publishPresence(true);
        }, 28000);
      };

      ws.onmessage = (ev) => {
        const chunk = new Uint8Array(ev.data);
        rxBuf = concatU8([rxBuf, chunk]);
        drainRxBuffer();
      };

      ws.onclose = () => {
        clearInterval(pingTimer);
        ws = null;
        if (connState !== "offline") {
          connState = "offline";
          onChange();
        }
        scheduleReconnect();
      };

      ws.onerror = () => {
        try { ws?.close(); } catch {}
      };
    }

    async function init() {
      loadLocal();
      if (!account || !account.id || !account.priv || !account.pub) {
        account = await generateIdentity();
        saveAccount();
      }
      onChange();
      connect();
      return account;
    }

    function normalizeId(raw) {
      const s = String(raw || "").trim().toUpperCase().replace(/[^A-Z0-9-]/g, "");
      if (/^MOPS-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(s)) return s;
      const flat = s.replace(/^MOPS/, "").replace(/-/g, "");
      if (/^[A-Z0-9]{8}$/.test(flat)) return `MOPS-${flat.slice(0, 4)}-${flat.slice(4, 8)}`;
      return "";
    }

    async function addFriendById(rawId, label) {
      if (!account) return { ok: false, error: "Профиль ещё создаётся" };
      const targetId = normalizeId(rawId);
      if (!targetId) return { ok: false, error: "Неверный формат ID (нужно MOPS-XXXX-XXXX)" };
      if (targetId === account.id) return { ok: false, error: "Это ваш собственный ID" };
      const existed = Boolean(friends[targetId]);
      if (!existed) {
        friends[targetId] = {
          id: targetId,
          nick: (label || "").trim() || targetId,
          color: PROFILE_COLORS[parseInt(targetId.slice(-2), 16) % PROFILE_COLORS.length],
          online: false,
          site: "",
          title: "",
          url: "",
          lastSeen: 0,
          addedAt: Date.now()
        };
        saveFriends();
        subscribeTopics([`${TOPIC_PREFIX}${targetId}/presence`]);
        onChange();
      }
      if (connState === "online") {
        const reqPkt = await signPacket(account, {
          type: "req",
          to: targetId,
          nick: account.nick,
          color: account.color
        });
        sendRaw(buildPublishPacket(`${TOPIC_PREFIX}${targetId}/req/${account.id}`, JSON.stringify(reqPkt), true));
      }
      return { ok: true, id: targetId, existed };
    }

    async function acceptRequest(reqId) {
      const r = requests[reqId];
      if (!r || !account) return;
      delete requests[reqId];
      friends[reqId] = {
        id: reqId,
        nick: r.nick || reqId,
        color: r.color || "#6366f1",
        online: false,
        site: "",
        title: "",
        url: "",
        lastSeen: r.ts || Date.now(),
        addedAt: Date.now()
      };
      saveFriends();
      if (connState === "online") {
        sendRaw(buildPublishPacket(`${TOPIC_PREFIX}${account.id}/req/${reqId}`, "", true));
        subscribeTopics([`${TOPIC_PREFIX}${reqId}/presence`]);
        const ackPkt = await signPacket(account, {
          type: "ack",
          to: reqId,
          nick: account.nick,
          color: account.color
        });
        sendRaw(buildPublishPacket(`${TOPIC_PREFIX}${reqId}/ack/${account.id}`, JSON.stringify(ackPkt), true));
      }
      onChange();
    }

    function declineRequest(reqId) {
      if (!requests[reqId] || !account) return;
      delete requests[reqId];
      if (connState === "online") {
        sendRaw(buildPublishPacket(`${TOPIC_PREFIX}${account.id}/req/${reqId}`, "", true));
      }
      onChange();
    }

    function removeFriend(fid) {
      if (!friends[fid]) return;
      delete friends[fid];
      saveFriends();
      onChange();
    }

    async function sendTabToFriend(fid, tabUrl, tabTitle) {
      if (!account || !friends[fid] || connState !== "online") return false;
      if (!/^https?:\/\//i.test(tabUrl || "")) return false;
      const shareId = `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
      const pkt = await signPacket(account, {
        type: "share",
        to: fid,
        nick: account.nick,
        url: String(tabUrl).slice(0, 400),
        title: String(tabTitle || tabUrl).slice(0, 90),
        shareId
      });
      sendRaw(buildPublishPacket(`${TOPIC_PREFIX}${fid}/share`, JSON.stringify(pkt), true));
      return true;
    }

    function clearPendingShare(fid) {
      if (friends[fid] && friends[fid].pendingShare) {
        delete friends[fid].pendingShare;
        saveFriends();
        onChange();
      }
    }

    function updateProfile({ nick, color, privacy }) {
      if (!account) return;
      if (typeof nick === "string" && nick.trim()) account.nick = nick.trim().slice(0, 24);
      if (typeof color === "string" && color) account.color = color;
      if (typeof privacy === "string" && ["all", "domain", "online", "hidden"].includes(privacy)) {
        account.privacy = privacy;
      }
      saveAccount();
      lastPresenceKey = "";
      publishPresence(true);
      onChange();
    }

    function updateActivity(tab, isIncognito) {
      curTabSnapshot = tab ? { url: tab.url || "", title: tab.title || "" } : { url: "", title: "" };
      curIncognito = !!isIncognito;
      if (pubThrottleTimer) return;
      pubThrottleTimer = setTimeout(() => {
        pubThrottleTimer = 0;
        publishPresence(false);
      }, 1800);
    }

    function exportBackupCode() {
      if (!account) return "";
      const json = JSON.stringify(account);
      return "MOPSX-ACC:" + bufToB64Url(te.encode(json));
    }

    async function importBackupCode(code) {
      const clean = String(code || "").trim();
      if (!clean.startsWith("MOPSX-ACC:")) return { ok: false, error: "Нужен ключ вида MOPSX-ACC:..." };
      try {
        const parsed = JSON.parse(td.decode(b64UrlToBytes(clean.slice(10))));
        if (!parsed || !parsed.pub || !parsed.priv) return { ok: false, error: "Повреждённый ключ аккаунта" };
        const derived = await deriveIdFromPubJwk(parsed.pub);
        account = {
          v: 1,
          id: derived,
          nick: (parsed.nick || `Мопсик #${derived.slice(-4)}`).slice(0, 24),
          color: parsed.color || PROFILE_COLORS[0],
          privacy: parsed.privacy || "all",
          pub: parsed.pub,
          priv: parsed.priv
        };
        saveAccount();
        requests = {};
        lastPresenceKey = "";
        if (ws) { try { sendRaw(buildDisconnectPacket()); ws.close(); } catch {} ws = null; }
        connState = "offline";
        onChange();
        connect();
        return { ok: true, id: derived };
      } catch {
        return { ok: false, error: "Не удалось расшифровать ключ" };
      }
    }

    function shutdown() {
      destroyed = true;
      clearInterval(pingTimer);
      clearTimeout(reconnTimer);
      clearTimeout(pubThrottleTimer);
      if (ws && ws.readyState === 1 && account) {
        try {
          const offMsg = JSON.stringify({ v: 1, id: account.id, nick: account.nick, color: account.color, online: false, lwt: true });
          sendRaw(buildPublishPacket(`${TOPIC_PREFIX}${account.id}/presence`, offMsg, true));
          sendRaw(buildDisconnectPacket());
        } catch {}
      }
      try { ws?.close(); } catch {}
    }

    function getState() {
      const list = Object.values(friends).sort((a, b) => Number(!!b.online) - Number(!!a.online) || (b.lastSeen || 0) - (a.lastSeen || 0));
      const reqList = Object.values(requests).sort((a, b) => (b.ts || 0) - (a.ts || 0));
      return {
        account,
        connState,
        friends: list,
        requests: reqList,
        onlineCount: list.filter((f) => f.online).length
      };
    }

    return {
      COLORS: PROFILE_COLORS,
      init,
      getState,
      addFriendById,
      acceptRequest,
      declineRequest,
      removeFriend,
      sendTabToFriend,
      clearPendingShare,
      updateProfile,
      updateActivity,
      exportBackupCode,
      importBackupCode,
      shutdown
    };
  }

  window.createMopsFriendsClient = createFriendsClient;
})();
