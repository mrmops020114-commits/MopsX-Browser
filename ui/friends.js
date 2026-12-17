(() => {
  const RELAY_URL = "wss://broker.hivemq.com:8884/mqtt";
  const TOPIC_PREFIX = "mopsx/v1/acc/";
  const DIR_PREFIX = "mopsx/v1/dir/";
  const VAULT_PREFIX = "mopsx/v1/vault/";
  const ACC_STORAGE_KEY = "mopsx_account_v1";
  const FRIENDS_STORAGE_KEY = "mopsx_friends_v1";
  const SEEN_SHARES_KEY = "mopsx_seen_shares_v1";
  const SKIP_AUTH_KEY = "mopsx_auth_skipped_v1";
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
    const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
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
    return concatU8([new Uint8Array([(b.length >> 8) & 255, b.length & 255]), b]);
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
    const flags = hasWill ? (0x02 | 0x04 | 0x20) : 0x02;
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

  function buildUnsubscribePacket(msgId, topics) {
    const vh = new Uint8Array([(msgId >> 8) & 255, msgId & 255]);
    const parts = topics.map(encodeMqttStr);
    const pl = concatU8(parts);
    return concatU8([new Uint8Array([0xA2]), encodeVarLen(vh.length + pl.length), vh, pl]);
  }

  function buildDisconnectPacket() { return new Uint8Array([0xE0, 0x00]); }
  function buildPingPacket() { return new Uint8Array([0xC0, 0x00]); }

  async function sha256Hex(str) {
    const d = await crypto.subtle.digest("SHA-256", te.encode(str));
    return Array.from(new Uint8Array(d)).map((b) => b.toString(16).padStart(2, "0")).join("");
  }

  async function deriveEmailHash(email) {
    return sha256Hex(`mopsx-email-v1:${String(email || "").trim().toLowerCase()}`);
  }

  async function deriveVaultMaterials(email, password) {
    const normEmail = String(email || "").trim().toLowerCase();
    const baseKey = await crypto.subtle.importKey("raw", te.encode(String(password || "")), "PBKDF2", false, ["deriveBits"]);
    const bits = await crypto.subtle.deriveBits(
      { name: "PBKDF2", salt: te.encode(`mopsx-v2-salt:${normEmail}`), iterations: 60000, hash: "SHA-256" },
      baseKey,
      512
    );
    const all = new Uint8Array(bits);
    const aesRaw = all.slice(0, 32);
    const slotRaw = all.slice(32, 64);
    const slotHex = await sha256Hex(`slot:${bufToB64Url(slotRaw)}`);
    const aesKey = await crypto.subtle.importKey("raw", aesRaw, { name: "AES-GCM" }, true, ["encrypt", "decrypt"]);
    const aesJwk = await crypto.subtle.exportKey("jwk", aesKey);
    return { vaultSlot: slotHex.slice(0, 32), vaultKeyJwk: aesJwk };
  }

  async function encryptVault(vaultKeyJwk, dataObj) {
    const key = await crypto.subtle.importKey("jwk", vaultKeyJwk, { name: "AES-GCM" }, false, ["encrypt"]);
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, te.encode(JSON.stringify(dataObj)));
    return JSON.stringify({ v: 2, iv: bufToB64Url(iv), ct: bufToB64Url(ct) });
  }

  async function decryptVault(vaultKeyJwk, jsonStr) {
    const parsed = JSON.parse(jsonStr);
    if (!parsed || !parsed.iv || !parsed.ct) throw new Error("bad_vault");
    const key = await crypto.subtle.importKey("jwk", vaultKeyJwk, { name: "AES-GCM" }, false, ["decrypt"]);
    const pt = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: b64UrlToBytes(parsed.iv) },
      key,
      b64UrlToBytes(parsed.ct)
    );
    return JSON.parse(td.decode(pt));
  }

  async function deriveIdFromPubJwk(pubJwk) {
    const hex = (await sha256Hex(`${pubJwk.x}.${pubJwk.y}`)).toUpperCase();
    return `MOPS-${hex.slice(0, 4)}-${hex.slice(4, 8)}`;
  }

  async function generateIdentity({ nick, email, color, avatar, vaultSlot, vaultKeyJwk, emailHash }) {
    const kp = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
    const pub = await crypto.subtle.exportKey("jwk", kp.publicKey);
    const priv = await crypto.subtle.exportKey("jwk", kp.privateKey);
    const id = await deriveIdFromPubJwk(pub);
    return {
      v: 2,
      id,
      email: email || "",
      emailHash: emailHash || "",
      vaultSlot: vaultSlot || "",
      vaultKeyJwk: vaultKeyJwk || null,
      nick: nick || `Мопсик #${id.slice(-4)}`,
      color: color || PROFILE_COLORS[parseInt(id.slice(-2), 16) % PROFILE_COLORS.length],
      avatar: cleanAvatar(avatar),
      privacy: "all",
      pub: { kty: pub.kty, crv: pub.crv, x: pub.x, y: pub.y },
      priv
    };
  }

  function cleanAvatar(av) {
    const s = String(av || "").trim();
    if (!s || s.length > 16000) return "";
    if (/^data:image\/(png|jpeg|webp|gif);base64,/i.test(s) || /^preset:[a-z0-9_-]{1,16}$/i.test(s)) return s;
    return "";
  }

  function canonicalBody(obj) {
    return JSON.stringify({
      type: obj.type || "",
      id: obj.id || "",
      nick: obj.nick || "",
      color: obj.color || "",
      avatar: obj.avatar || "",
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
    const payload = { v: 2, ...fields, id: acc.id, pub: acc.pub, ts: Date.now() };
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

  function compressAvatarFile(file) {
    return new Promise((resolve, reject) => {
      if (!file) return reject(new Error("Файл не выбран"));
      const rd = new FileReader();
      rd.onload = () => {
        const img = new Image();
        img.onload = () => {
          const size = 96;
          const c = document.createElement("canvas");
          c.width = size; c.height = size;
          const ctx = c.getContext("2d");
          const s = Math.min(img.width, img.height);
          const sx = (img.width - s) / 2;
          const sy = (img.height - s) / 2;
          ctx.drawImage(img, sx, sy, s, s, 0, 0, size, size);
          let out = c.toDataURL("image/webp", 0.78);
          if (!out.startsWith("data:image/webp") || out.length > 14000) {
            out = c.toDataURL("image/jpeg", 0.74);
          }
          if (out.length > 15500) {
            out = c.toDataURL("image/jpeg", 0.52);
          }
          resolve(out);
        };
        img.onerror = () => reject(new Error("Не удалось прочитать картинку"));
        img.src = rd.result;
      };
      rd.onerror = () => reject(new Error("Ошибка чтения файла"));
      rd.readAsDataURL(file);
    });
  }

  function createFriendsClient(opts = {}) {
    const relayUrl = opts.relayUrl || RELAY_URL;
    const onChange = typeof opts.onChange === "function" ? opts.onChange : () => {};
    const onNotify = typeof opts.onNotify === "function" ? opts.onNotify : () => {};

    let account = null;
    let friends = {};
    let requests = {};
    let seenShares = {};
    let ws = null;
    let rxBuf = new Uint8Array(0);
    let connState = "offline";
    let subSeq = 1;
    let pingTimer = 0;
    let reconnTimer = 0;
    let reconnAttempt = 0;
    let pubThrottleTimer = 0;
    let vaultThrottleTimer = 0;
    let lastPresenceKey = "";
    let curTabSnapshot = { url: "", title: "" };
    let curIncognito = false;
    let destroyed = false;
    let probes = new Map(); // topic -> [{ resolve, timer }]
    let guestClientId = `mopsx_guest_${Math.random().toString(36).slice(2, 8)}`;

    function loadLocal() {
      try {
        const rawAcc = localStorage.getItem(ACC_STORAGE_KEY);
        if (rawAcc) account = JSON.parse(rawAcc);
      } catch { account = null; }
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
      try {
        if (account) localStorage.setItem(ACC_STORAGE_KEY, JSON.stringify(account));
        else localStorage.removeItem(ACC_STORAGE_KEY);
      } catch {}
    }

    function saveFriends(skipVaultSync = false) {
      try { localStorage.setItem(FRIENDS_STORAGE_KEY, JSON.stringify(friends)); } catch {}
      if (!skipVaultSync && account && account.vaultSlot && account.vaultKeyJwk) {
        clearTimeout(vaultThrottleTimer);
        vaultThrottleTimer = setTimeout(() => { syncVault(); }, 900);
      }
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

    function unsubscribeTopics(list) {
      if (!list.length || !ws || ws.readyState !== 1) return;
      subSeq = (subSeq % 65000) + 1;
      sendRaw(buildUnsubscribePacket(subSeq, list));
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

    function ensureOnline(timeoutMs = 5500) {
      if (connState === "online") return Promise.resolve(true);
      connect();
      return new Promise((resolve) => {
        const start = Date.now();
        const t = setInterval(() => {
          if (connState === "online") { clearInterval(t); resolve(true); }
          else if (Date.now() - start >= timeoutMs) { clearInterval(t); resolve(false); }
        }, 60);
      });
    }

    async function probeRetained(topic, timeoutMs = 1800) {
      const ok = await ensureOnline(4500);
      if (!ok) return null;
      return new Promise((resolve) => {
        const entry = {
          resolve: (val) => {
            clearTimeout(entry.timer);
            unsubscribeTopics([topic]);
            resolve(val);
          },
          timer: setTimeout(() => {
            const arr = (probes.get(topic) || []).filter((x) => x !== entry);
            if (arr.length) probes.set(topic, arr); else probes.delete(topic);
            unsubscribeTopics([topic]);
            resolve(null);
          }, timeoutMs)
        };
        const arr = probes.get(topic) || [];
        arr.push(entry);
        probes.set(topic, arr);
        subscribeTopics([topic]);
      });
    }

    async function syncVault() {
      if (!account || !account.vaultSlot || !account.vaultKeyJwk || connState !== "online") return;
      try {
        const bundle = {
          v: 2,
          id: account.id,
          email: account.email || "",
          emailHash: account.emailHash || "",
          nick: account.nick,
          color: account.color,
          avatar: account.avatar || "",
          privacy: account.privacy || "all",
          pub: account.pub,
          priv: account.priv,
          friends: Object.values(friends).map((f) => ({
            id: f.id,
            nick: f.nick,
            color: f.color,
            avatar: f.avatar || "",
            addedAt: f.addedAt || Date.now()
          }))
        };
        const enc = await encryptVault(account.vaultKeyJwk, bundle);
        sendRaw(buildPublishPacket(`${VAULT_PREFIX}${account.vaultSlot}`, enc, true));
      } catch {}
    }

    async function publishDirectory() {
      if (!account || !account.emailHash || connState !== "online") return;
      const pkt = await signPacket(account, {
        type: "dir",
        nick: account.nick,
        color: account.color,
        avatar: account.avatar || ""
      });
      sendRaw(buildPublishPacket(`${DIR_PREFIX}${account.emailHash}`, JSON.stringify(pkt), true));
    }

    async function publishPresence(force = false) {
      if (!account || connState !== "online") return;
      const act = sanitizeActivity(curTabSnapshot, account.privacy || "all", curIncognito);
      const key = `${account.nick}|${account.color}|${account.avatar}|${account.privacy}|${act.online}|${act.site}|${act.title}|${act.url}`;
      if (!force && key === lastPresenceKey) return;
      lastPresenceKey = key;
      const pkt = await signPacket(account, {
        type: "presence",
        nick: account.nick,
        color: account.color,
        avatar: account.avatar || "",
        privacy: account.privacy || "all",
        online: act.online,
        site: act.site,
        title: act.title,
        url: act.url
      });
      sendRaw(buildPublishPacket(`${TOPIC_PREFIX}${account.id}/presence`, JSON.stringify(pkt), true));
    }

    async function handleMqttPublish(topic, payloadText) {
      if (probes.has(topic)) {
        const list = probes.get(topic);
        probes.delete(topic);
        list.forEach((p) => p.resolve(payloadText || null));
        return;
      }
      if (!account || !payloadText) return;
      let pkt = null;
      try { pkt = JSON.parse(payloadText); } catch { return; }
      if (!pkt || typeof pkt !== "object" || !pkt.id) return;

      const presSuffix = "/presence";
      if (topic.startsWith(TOPIC_PREFIX) && topic.endsWith(presSuffix)) {
        const fid = topic.slice(TOPIC_PREFIX.length, topic.length - presSuffix.length);
        if (fid !== pkt.id || !friends[fid]) return;
        if (pkt.lwt && pkt.online === false) {
          friends[fid] = { ...friends[fid], online: false, lastSeen: Date.now() };
          saveFriends(true);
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
          avatar: cleanAvatar(pkt.avatar) || friends[fid].avatar || "",
          online: !!pkt.online,
          site: pkt.online ? (pkt.site || "") : friends[fid].site,
          title: pkt.online ? (pkt.title || "") : friends[fid].title,
          url: pkt.online ? (pkt.url || "") : "",
          lastSeen: Number(pkt.ts || Date.now())
        };
        saveFriends(true);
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
          requests[sid] = {
            id: sid,
            nick: pkt.nick || sid,
            color: pkt.color || "#6366f1",
            avatar: cleanAvatar(pkt.avatar),
            ts: pkt.ts || Date.now()
          };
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
            avatar: cleanAvatar(pkt.avatar),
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
          friends[fid].avatar = cleanAvatar(pkt.avatar) || friends[fid].avatar || "";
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
        saveFriends(true);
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

        if (ptype === 2) {
          if (body.length >= 2 && body[1] === 0) {
            connState = "online";
            reconnAttempt = 0;
            subscribeAll();
            publishPresence(true);
            onChange();
          }
        } else if (ptype === 3) {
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
      reconnTimer = setTimeout(() => { reconnTimer = 0; connect(); }, delay);
    }

    function connect() {
      if (destroyed) return;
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
        const cid = account
          ? `mopsx_${account.id.slice(5)}_${Math.random().toString(36).slice(2, 7)}`
          : guestClientId;
        const willTopic = account ? `${TOPIC_PREFIX}${account.id}/presence` : "";
        const willMsg = account
          ? JSON.stringify({ v: 2, id: account.id, nick: account.nick, color: account.color, online: false, lwt: true })
          : "";
        sendRaw(buildConnectPacket(cid, willTopic, willMsg));
        clearInterval(pingTimer);
        pingTimer = setInterval(() => {
          sendRaw(buildPingPacket());
          if (account) publishPresence(true);
        }, 28000);
      };

      ws.onmessage = (ev) => {
        rxBuf = concatU8([rxBuf, new Uint8Array(ev.data)]);
        drainRxBuffer();
      };

      ws.onclose = () => {
        clearInterval(pingTimer);
        ws = null;
        if (connState !== "offline") { connState = "offline"; onChange(); }
        scheduleReconnect();
      };

      ws.onerror = () => { try { ws?.close(); } catch {} };
    }

    function reconnectForAccount() {
      if (ws) { try { sendRaw(buildDisconnectPacket()); ws.close(); } catch {} ws = null; }
      connState = "offline";
      lastPresenceKey = "";
      connect();
    }

    async function init() {
      loadLocal();
      const skipped = (() => { try { return localStorage.getItem(SKIP_AUTH_KEY) === "1"; } catch { return false; } })();
      const needsOnboarding = (!account || !account.email) && !skipped;
      onChange();
      if (account) connect();
      return { account, needsOnboarding };
    }

    async function registerAccount({ nick, email, password, avatar, color }) {
      const cleanNick = String(nick || "").trim().slice(0, 24);
      const cleanEmail = String(email || "").trim().toLowerCase();
      const cleanPass = String(password || "");
      if (cleanNick.length < 2) return { ok: false, error: "Введите ник (минимум 2 символа)" };
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(cleanEmail)) return { ok: false, error: "Введите корректную почту" };
      if (cleanPass.length < 4) return { ok: false, error: "Пароль минимум 4 символа" };

      const connected = await ensureOnline(5500);
      const emailHash = await deriveEmailHash(cleanEmail);
      const { vaultSlot, vaultKeyJwk } = await deriveVaultMaterials(cleanEmail, cleanPass);

      if (connected) {
        const existingDir = await probeRetained(`${DIR_PREFIX}${emailHash}`, 1100);
        if (existingDir) {
          return { ok: false, error: "Эта почта уже занята — войдите в свой аккаунт" };
        }
      }

      account = await generateIdentity({
        nick: cleanNick,
        email: cleanEmail,
        color: color || PROFILE_COLORS[0],
        avatar,
        vaultSlot,
        vaultKeyJwk,
        emailHash
      });
      requests = {};
      saveAccount();
      try { localStorage.removeItem(SKIP_AUTH_KEY); } catch {}
      reconnectForAccount();
      await ensureOnline(5500);
      await syncVault();
      await publishDirectory();
      await publishPresence(true);
      onChange();
      return { ok: true, id: account.id };
    }

    async function loginAccount({ email, password }) {
      const cleanEmail = String(email || "").trim().toLowerCase();
      const cleanPass = String(password || "");
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(cleanEmail)) return { ok: false, error: "Введите корректную почту" };
      if (cleanPass.length < 4) return { ok: false, error: "Введите пароль" };

      const connected = await ensureOnline(5500);
      if (!connected) return { ok: false, error: "Нет связи с сетью — попробуйте чуть позже" };

      const { vaultSlot, vaultKeyJwk } = await deriveVaultMaterials(cleanEmail, cleanPass);
      const rawVault = await probeRetained(`${VAULT_PREFIX}${vaultSlot}`, 2600);
      if (!rawVault) return { ok: false, error: "Неверная почта или пароль" };

      let data = null;
      try { data = await decryptVault(vaultKeyJwk, rawVault); } catch {
        return { ok: false, error: "Неверный пароль" };
      }
      if (!data || !data.pub || !data.priv) return { ok: false, error: "Аккаунт повреждён" };

      const derived = await deriveIdFromPubJwk(data.pub);
      const emailHash = data.emailHash || await deriveEmailHash(cleanEmail);
      account = {
        v: 2,
        id: derived,
        email: cleanEmail,
        emailHash,
        vaultSlot,
        vaultKeyJwk,
        nick: (data.nick || `Мопсик #${derived.slice(-4)}`).slice(0, 24),
        color: data.color || PROFILE_COLORS[0],
        avatar: cleanAvatar(data.avatar),
        privacy: data.privacy || "all",
        pub: data.pub,
        priv: data.priv
      };
      if (Array.isArray(data.friends)) {
        const nextF = {};
        for (const fr of data.friends) {
          if (!fr || !fr.id) continue;
          nextF[fr.id] = {
            id: fr.id,
            nick: fr.nick || fr.id,
            color: fr.color || PROFILE_COLORS[0],
            avatar: cleanAvatar(fr.avatar),
            online: false,
            site: "",
            title: "",
            url: "",
            lastSeen: 0,
            addedAt: fr.addedAt || Date.now()
          };
        }
        friends = nextF;
        saveFriends(true);
      }
      requests = {};
      saveAccount();
      try { localStorage.removeItem(SKIP_AUTH_KEY); } catch {}
      reconnectForAccount();
      await ensureOnline(5500);
      await publishPresence(true);
      onChange();
      return { ok: true, id: account.id };
    }

    function skipOnboarding() {
      try { localStorage.setItem(SKIP_AUTH_KEY, "1"); } catch {}
    }

    function logout() {
      if (ws && ws.readyState === 1 && account) {
        try {
          const offMsg = JSON.stringify({ v: 2, id: account.id, nick: account.nick, color: account.color, online: false, lwt: true });
          sendRaw(buildPublishPacket(`${TOPIC_PREFIX}${account.id}/presence`, offMsg, true));
          sendRaw(buildDisconnectPacket());
        } catch {}
        try { ws.close(); } catch {}
        ws = null;
      }
      account = null;
      friends = {};
      requests = {};
      lastPresenceKey = "";
      connState = "offline";
      saveAccount();
      saveFriends(true);
      onChange();
    }

    function normalizeId(raw) {
      const s = String(raw || "").trim().toUpperCase().replace(/[^A-Z0-9-]/g, "");
      if (/^MOPS-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(s)) return s;
      const flat = s.replace(/^MOPS/, "").replace(/-/g, "");
      if (/^[A-Z0-9]{8}$/.test(flat)) return `MOPS-${flat.slice(0, 4)}-${flat.slice(4, 8)}`;
      return "";
    }

    async function addFriend(rawInput, label) {
      if (!account) return { ok: false, error: "Сначала войдите или создайте аккаунт" };
      const clean = String(rawInput || "").trim();
      let targetId = "";
      let dirNick = "";
      let dirColor = "";
      let dirAvatar = "";

      if (clean.includes("@")) {
        const eh = await deriveEmailHash(clean.toLowerCase());
        const rawDir = await probeRetained(`${DIR_PREFIX}${eh}`, 2400);
        if (!rawDir) return { ok: false, error: "Пользователь с такой почтой не найден" };
        let parsed = null;
        try { parsed = JSON.parse(rawDir); } catch {}
        if (!parsed || !(await verifyPacket(parsed))) return { ok: false, error: "Не удалось проверить профиль по почте" };
        targetId = parsed.id;
        dirNick = parsed.nick || "";
        dirColor = parsed.color || "";
        dirAvatar = cleanAvatar(parsed.avatar);
      } else {
        targetId = normalizeId(clean);
      }

      if (!targetId) return { ok: false, error: "Введите почту или ID друга (MOPS-XXXX-XXXX)" };
      if (targetId === account.id) return { ok: false, error: "Нельзя добавить самого себя" };

      const existed = Boolean(friends[targetId]);
      if (!existed) {
        friends[targetId] = {
          id: targetId,
          nick: (label || "").trim() || dirNick || targetId,
          color: dirColor || PROFILE_COLORS[parseInt(targetId.slice(-2), 16) % PROFILE_COLORS.length],
          avatar: dirAvatar,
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
          color: account.color,
          avatar: account.avatar || ""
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
        avatar: cleanAvatar(r.avatar),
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
          color: account.color,
          avatar: account.avatar || ""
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
        saveFriends(true);
        onChange();
      }
    }

    function updateProfile({ nick, color, avatar, privacy }) {
      if (!account) return;
      if (typeof nick === "string" && nick.trim()) account.nick = nick.trim().slice(0, 24);
      if (typeof color === "string" && color) account.color = color;
      if (typeof avatar === "string") account.avatar = cleanAvatar(avatar);
      if (typeof privacy === "string" && ["all", "domain", "online", "hidden"].includes(privacy)) {
        account.privacy = privacy;
      }
      saveAccount();
      lastPresenceKey = "";
      publishPresence(true);
      publishDirectory();
      clearTimeout(vaultThrottleTimer);
      vaultThrottleTimer = setTimeout(() => { syncVault(); }, 700);
      onChange();
    }

    function updateActivity(tab, isIncognito) {
      curTabSnapshot = tab ? { url: tab.url || "", title: tab.title || "" } : { url: "", title: "" };
      curIncognito = !!isIncognito;
      if (!account || pubThrottleTimer) return;
      pubThrottleTimer = setTimeout(() => {
        pubThrottleTimer = 0;
        publishPresence(false);
      }, 1500);
    }

    function exportBackupCode() {
      if (!account) return "";
      return "MOPSX-ACC:" + bufToB64Url(te.encode(JSON.stringify(account)));
    }

    async function importBackupCode(code) {
      const clean = String(code || "").trim();
      if (!clean.startsWith("MOPSX-ACC:")) return { ok: false, error: "Нужен ключ вида MOPSX-ACC:..." };
      try {
        const parsed = JSON.parse(td.decode(b64UrlToBytes(clean.slice(10))));
        if (!parsed || !parsed.pub || !parsed.priv) return { ok: false, error: "Повреждённый ключ аккаунта" };
        const derived = await deriveIdFromPubJwk(parsed.pub);
        account = {
          v: 2,
          id: derived,
          email: parsed.email || "",
          emailHash: parsed.emailHash || (parsed.email ? await deriveEmailHash(parsed.email) : ""),
          vaultSlot: parsed.vaultSlot || "",
          vaultKeyJwk: parsed.vaultKeyJwk || null,
          nick: (parsed.nick || `Мопсик #${derived.slice(-4)}`).slice(0, 24),
          color: parsed.color || PROFILE_COLORS[0],
          avatar: cleanAvatar(parsed.avatar),
          privacy: parsed.privacy || "all",
          pub: parsed.pub,
          priv: parsed.priv
        };
        saveAccount();
        try { localStorage.removeItem(SKIP_AUTH_KEY); } catch {}
        requests = {};
        reconnectForAccount();
        onChange();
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
      clearTimeout(vaultThrottleTimer);
      if (ws && ws.readyState === 1 && account) {
        try {
          const offMsg = JSON.stringify({ v: 2, id: account.id, nick: account.nick, color: account.color, online: false, lwt: true });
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
      registerAccount,
      loginAccount,
      skipOnboarding,
      logout,
      addFriend,
      addFriendById: addFriend,
      acceptRequest,
      declineRequest,
      removeFriend,
      sendTabToFriend,
      clearPendingShare,
      updateProfile,
      updateActivity,
      exportBackupCode,
      importBackupCode,
      compressAvatarFile,
      shutdown
    };
  }

  window.createMopsFriendsClient = createFriendsClient;
})();
