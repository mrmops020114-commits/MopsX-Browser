(() => {
  const STORAGE_KEY = "mopsx_ui_lang";

  const LANGS = [
    { code: "ru", name: "Russian", native: "Русский", locale: "ru-RU", dir: "ltr" },
    { code: "en", name: "English", native: "English", locale: "en-US", dir: "ltr" },
    { code: "uk", name: "Ukrainian", native: "Українська", locale: "uk-UA", dir: "ltr" },
    { code: "be", name: "Belarusian", native: "Беларуская", locale: "be-BY", dir: "ltr" },
    { code: "kk", name: "Kazakh", native: "Қазақша", locale: "kk-KZ", dir: "ltr" },
    { code: "de", name: "German", native: "Deutsch", locale: "de-DE", dir: "ltr" },
    { code: "fr", name: "French", native: "Français", locale: "fr-FR", dir: "ltr" },
    { code: "es", name: "Spanish", native: "Español", locale: "es-ES", dir: "ltr" },
    { code: "it", name: "Italian", native: "Italiano", locale: "it-IT", dir: "ltr" },
    { code: "pt", name: "Portuguese", native: "Português", locale: "pt-BR", dir: "ltr" },
    { code: "pl", name: "Polish", native: "Polski", locale: "pl-PL", dir: "ltr" },
    { code: "tr", name: "Turkish", native: "Türkçe", locale: "tr-TR", dir: "ltr" },
    { code: "nl", name: "Dutch", native: "Nederlands", locale: "nl-NL", dir: "ltr" },
    { code: "cs", name: "Czech", native: "Čeština", locale: "cs-CZ", dir: "ltr" },
    { code: "sv", name: "Swedish", native: "Svenska", locale: "sv-SE", dir: "ltr" },
    { code: "ar", name: "Arabic", native: "العربية", locale: "ar-SA", dir: "rtl" },
    { code: "hi", name: "Hindi", native: "हिन्दी", locale: "hi-IN", dir: "ltr" },
    { code: "zh", name: "Chinese", native: "中文 (简体)", locale: "zh-CN", dir: "ltr" },
    { code: "ja", name: "Japanese", native: "日本語", locale: "ja-JP", dir: "ltr" },
    { code: "ko", name: "Korean", native: "한국어", locale: "ko-KR", dir: "ltr" }
  ];

  const CODE_IDX = Object.fromEntries(LANGS.map((l, i) => [l.code, i]));

  // Order matches LANGS:
  // [ru, en, uk, be, kk, de, fr, es, it, pt, pl, tr, nl, cs, sv, ar, hi, zh, ja, ko]
  const PHRASES = {
    "Меню": ["Меню", "Menu", "Меню", "Меню", "Мәзір", "Menü", "Menu", "Menú", "Menu", "Menu", "Menu", "Menü", "Menu", "Menu", "Meny", "القائمة", "मेनू", "菜单", "メニュー", "메뉴"],
    "Назад": ["Назад", "Back", "Назад", "Назад", "Артқа", "Zurück", "Retour", "Atrás", "Indietro", "Voltar", "Wstecz", "Geri", "Terug", "Zpět", "Tillbaka", "رجوع", "वापस", "返回", "戻る", "뒤로"],
    "Вперёд": ["Вперёд", "Forward", "Вперед", "Наперад", "Алға", "Vorwärts", "Avancer", "Adelante", "Avanti", "Avançar", "Dalej", "İleri", "Vooruit", "Vpřed", "Framåt", "تقدم", "आगे", "前进", "進む", "앞으로"],
    "Обновить": ["Обновить", "Reload", "Оновити", "Абнавіць", "Жаңарту", "Neu laden", "Actualiser", "Recargar", "Ricarica", "Recarregar", "Odśwież", "Yenile", "Vernieuwen", "Obnovit", "Uppdatera", "تحديث", "रीलोड", "刷新", "再読み込み", "새로고침"],
    "Домой": ["Домой", "Home", "Додому", "Дадому", "Басты бет", "Startseite", "Accueil", "Inicio", "Home", "Início", "Strona główna", "Ana sayfa", "Startpagina", "Domů", "Hem", "الرئيسية", "होम", "主页", "ホーム", "홈"],
    "Новая вкладка": ["Новая вкладка", "New Tab", "Нова вкладка", "Новая ўкладка", "Жаңа қойынды", "Neuer Tab", "Nouvel onglet", "Nueva pestaña", "Nuova scheda", "Nova guia", "Nowa karta", "Yeni sekme", "Nieuw tabblad", "Nová karta", "Ny flik", "تبويب جديد", "नया टैब", "新标签页", "新しいタブ", "새 탭"],
    "Вернуть вкладку": ["Вернуть вкладку", "Reopen tab", "Повернути вкладку", "Вярнуць укладку", "Қойындыны қайтару", "Tab wiederherstellen", "Rouvrir l'onglet", "Reabrir pestaña", "Riapri scheda", "Reabrir guia", "Przywróć kartę", "Sekmeyi geri aç", "Tabblad heropenen", "Znovu otevřít", "Öppna stängd flik", "إعادة فتح التبويب", "टैब पुनः खोलें", "恢复标签页", "タブを復元", "닫은 탭 열기"],
    "Окно Инкогнито": ["Окно Инкогнито", "Incognito Window", "Вікно Інкогніто", "Акно Інкогніта", "Инкогнито терезесі", "Inkognito-Fenster", "Navigation privée", "Ventana incógnito", "Finestra incognito", "Janela anônima", "Okno incognito", "Gizli Pencere", "Incognitovenster", "Anonymní okno", "Inkognitofönster", "نافذة متخفية", "गुप्त विंडो", "无痕窗口", "シークレット", "시크릿 창"],
    "На весь экран": ["На весь экран", "Fullscreen", "На весь екран", "На ўвесь экран", "Толық экран", "Vollbild", "Plein écran", "Pantalla completa", "Schermo intero", "Tela cheia", "Pełny ekran", "Tam ekran", "Volledig scherm", "Celá obrazovka", "Helskärm", "ملء الشاشة", "पूर्ण स्क्रीन", "全屏", "全画面", "전체 화면"],
    "Введите адрес или поисковый запрос...": ["Введите адрес или поисковый запрос...", "Search or enter address...", "Введіть адресу або запит...", "Увядзіце адрас або запыт...", "Мекенжай немесе іздеу енгізіңіз...", "Adresse oder Suche eingeben...", "Rechercher ou saisir une URL...", "Buscar o escribir dirección...", "Cerca o inserisci indirizzo...", "Pesquise ou digite o endereço...", "Wpisz adres lub wyszukaj...", "Adres veya arama girin...", "Zoek of voer adres in...", "Zadejte adresu nebo hledání...", "Sök eller ange adress...", "ابحث أو أدخل عنواناً...", "खोजें या पता दर्ज करें...", "搜索或输入网址...", "検索またはURLを入力...", "검색어 또는 주소 입력..."],
    "Найти в сети или открыть сайт...": ["Найти в сети или открыть сайт...", "Search web or open site...", "Знайти в мережі або відкрити сайт...", "Знайсці ў сетцы або адкрыць сайт...", "Желіден іздеу немесе сайт ашу...", "Im Web suchen oder Website öffnen...", "Rechercher sur le web...", "Buscar en la web o abrir sitio...", "Cerca sul web o apri un sito...", "Pesquisar na web ou abrir site...", "Szukaj w sieci lub otwórz stronę...", "Web'de ara veya site aç...", "Zoek op web of open site...", "Hledat na webu nebo otevřít web...", "Sök på webben eller öppna...", "ابحث في الويب أو افتح موقعاً...", "वेब पर खोजें या साइट खोलें...", "搜索网络或打开网站...", "Webを検索またはサイトを開く...", "웹 검색 또는 사이트 열기..."],
    "Закладки": ["Закладки", "Bookmarks", "Закладки", "Закладкі", "Бетбелгілер", "Lesezeichen", "Favoris", "Marcadores", "Preferiti", "Favoritos", "Zakładki", "Yer İmleri", "Bladwijzers", "Záložky", "Bokmärken", "الإشارات", "बुकमार्क", "书签", "ブックマーク", "북마크"],
    "История": ["История", "History", "Історія", "Гісторыя", "Тарих", "Verlauf", "Historique", "Historial", "Cronologia", "Histórico", "Historia", "Geçmiş", "Geschiedenis", "Historie", "Historik", "السجل", "इतिहास", "历史记录", "履歴", "방문 기록"],
    "Загрузки": ["Загрузки", "Downloads", "Завантаження", "Загрузкі", "Жүктемелер", "Downloads", "Téléchargements", "Descargas", "Download", "Downloads", "Pobrane", "İndirilenler", "Downloads", "Stahování", "Hämtningar", "التنزيلات", "डाउनलोड", "下载", "ダウンロード", "다운로드"],
    "Плагины и моды": ["Плагины и моды", "Plugins & Mods", "Плагіни та моди", "Плагіны і моды", "Плагиндер", "Plugins & Mods", "Extensions & Mods", "Plugins y mods", "Plugin e mod", "Plugins e mods", "Wtyczki i mody", "Eklentiler", "Plug-ins", "Doplňky", "Tillägg", "الإضافات", "प्लगइन्स", "插件与扩展", "プラグイン", "플러그인"],
    "Аналитика и статистика": ["Аналитика и статистика", "Analytics & Stats", "Аналітика і статистика", "Аналітыка і статыстыка", "Аналитика", "Analytik & Statistik", "Analytique & Stats", "Analítica y stats", "Analitica e statistiche", "Análise e dados", "Analityka", "Analitik", "Statistieken", "Analytika", "Analys", "التحليلات", "विश्लेषण", "统计与分析", "分析と統計", "통계 및 분석"],
    "Аналитика": ["Аналитика", "Analytics", "Аналітика", "Аналітыка", "Аналитика", "Analytik", "Analytique", "Analítica", "Analitica", "Análise", "Analityka", "Analitik", "Analytiek", "Analytika", "Analys", "التحليلات", "विश्लेषण", "分析", "分析", "분석"],
    "Обновления MopsX": ["Обновления MopsX", "MopsX Updates", "Оновлення MopsX", "Абнаўленні MopsX", "MopsX жаңартулары", "MopsX Updates", "Mises à jour MopsX", "Actualizaciones MopsX", "Aggiornamenti MopsX", "Atualizações MopsX", "Aktualizacje MopsX", "MopsX Güncellemeleri", "MopsX Updates", "Aktualizace MopsX", "MopsX-uppdateringar", "تحديثات MopsX", "MopsX अपडेट", "MopsX 更新", "MopsX アップデート", "MopsX 업데이트"],
    "Обновления": ["Обновления", "Updates", "Оновлення", "Абнаўленні", "Жаңартулар", "Updates", "Mises à jour", "Actualizaciones", "Aggiornamenti", "Atualizações", "Aktualizacje", "Güncellemeler", "Updates", "Aktualizace", "Uppdateringar", "التحديثات", "अपडेट", "更新", "アップデート", "업데이트"],
    "Язык интерфейса": ["Язык интерфейса", "Language", "Мова інтерфейсу", "Мова інтэрфейсу", "Интерфейс тілі", "Sprache", "Langue", "Idioma", "Lingua", "Idioma", "Język", "Dil", "Taal", "Jazyk", "Språk", "اللغة", "भाषा", "界面语言", "表示言語", "언어"],
    "Язык / Language": ["Язык / Language", "Language", "Мова / Language", "Мова / Language", "Тіл / Language", "Sprache", "Langue", "Idioma", "Lingua", "Idioma", "Język", "Dil", "Taal", "Jazyk", "Språk", "اللغة", "भाषा", "语言", "言語", "언어"],
    "Жидкое стекло": ["Жидкое стекло", "Liquid Glass", "Рідке скло", "Вадкае шкло", "Сұйық әйнек", "Flüssiges Glas", "Verre liquide", "Vidrio líquido", "Vetro liquido", "Vidro líquido", "Płynne szkło", "Sıvı Cam", "Vloeibaar glas", "Tekuté sklo", "Flytande glas", "زجاج سائل", "लिक्विड ग्लास", "液态玻璃", "リキッドガラス", "리퀴드 글래스"],
    "Виджеты и часы": ["Виджеты и часы", "Widgets & Clock", "Віджети та годинник", "Віджэты і гадзіннік", "Виджеттер мен сағат", "Widgets & Uhr", "Widgets & Horloge", "Widgets y reloj", "Widget e orologio", "Widgets e relógio", "Widżety i zegar", "Widget ve Saat", "Widgets & Klok", "Widgety a hodiny", "Widgetar och klocka", "الأدوات والساعة", "विजेट और घड़ी", "小组件与时钟", "ウィジェットと時計", "위젯 및 시계"],
    "Оформление": ["Оформление", "Appearance", "Оформлення", "Афармленне", "Безендіру", "Design", "Apparence", "Apariencia", "Aspetto", "Aparência", "Wygląd", "Görünüm", "Uiterlijk", "Vzhled", "Utseende", "المظهر", "दिखावट", "外观", "外観", "모양"],
    "Часы и макет": ["Часы и макет", "Clock & Layout", "Годинник і макет", "Гадзіннік і макет", "Сағат және макет", "Uhr & Layout", "Horloge & Disposition", "Reloj y diseño", "Orologio e layout", "Relógio e layout", "Zegar i układ", "Saat ve Düzen", "Klok & Indeling", "Hodiny a rozvržení", "Klocka och layout", "الساعة والتخطيط", "घड़ी और लेआउट", "时钟与布局", "時計とレイアウト", "시계 및 레이아웃"],
    "Функции": ["Функции", "Features", "Функції", "Функцыі", "Мүмкіндіктер", "Funktionen", "Fonctions", "Funciones", "Funzioni", "Recursos", "Funkcje", "Özellikler", "Functies", "Funkce", "Funktioner", "الميزات", "सुविधाएँ", "功能", "機能", "기능"],
    "Все настройки": ["Все настройки", "All Settings", "Усі налаштування", "Усе налады", "Барлық баптаулар", "Alle Einstellungen", "Tous les paramètres", "Todos los ajustes", "Tutte le impostazioni", "Todas as opções", "Wszystkie ustawienia", "Tüm Ayarlar", "Alle instellingen", "Všechna nastavení", "Alla inställningar", "كل الإعدادات", "सभी सेटिंग्स", "全部设置", "すべての設定", "모든 설정"],
    "Открыть →": ["Открыть →", "Open →", "Відкрити →", "Адкрыць →", "Ашу →", "Öffnen →", "Ouvrir →", "Abrir →", "Apri →", "Abrir →", "Otwórz →", "Aç →", "Openen →", "Otevřít →", "Öppna →", "فتح →", "खोलें →", "打开 →", "開く →", "열기 →"],
    "Настроить →": ["Настроить →", "Customize →", "Налаштувати →", "Наладзіць →", "Баптау →", "Anpassen →", "Configurer →", "Ajustar →", "Personalizza →", "Configurar →", "Dostosuj →", "Özelleştir →", "Aanpassen →", "Upravit →", "Anpassa →", "تخصيص →", "कस्टमाइज़ →", "自定义 →", "設定 →", "설정 →"],
    "Включено": ["Включено", "Enabled", "Увімкнено", "Уключана", "Қосулы", "Aktiviert", "Activé", "Activado", "Attivo", "Ativado", "Włączone", "Etkin", "Ingeschakeld", "Zapnuto", "Aktiverad", "مفعّل", "चालू", "已开启", "オン", "켜짐"],
    "Включён": ["Включён", "Active", "Увімкнено", "Уключаны", "Қосулы", "Aktiv", "Actif", "Activo", "Attivo", "Ativo", "Włączony", "Etkin", "Actief", "Zapnuto", "Aktiv", "مفعّل", "सक्रिय", "已开启", "有効", "활성"],
    "Выкл": ["Выкл", "Off", "Вимк", "Выкл", "Өшірулі", "Aus", "Désact.", "No", "Off", "Desl.", "Wył.", "Kapalı", "Uit", "Vyp", "Av", "إيقاف", "बंद", "关", "オフ", "꺼짐"],
    "Доброй ночи": ["Доброй ночи", "Good night", "Доброї ночі", "Добрай ночы", "Қайырлы түн", "Gute Nacht", "Bonne nuit", "Buenas noches", "Buonanotte", "Boa noite", "Dobranoc", "İyi geceler", "Goedenacht", "Dobrou noc", "God natt", "ليلة سعيدة", "शुभ रात्रि", "晚安", "おやすみなさい", "안녕히 주무세요"],
    "Доброе утро": ["Доброе утро", "Good morning", "Доброго ранку", "Добрай раніцы", "Қайырлы таң", "Guten Morgen", "Bonjour", "Buenos días", "Buongiorno", "Bom dia", "Dzień dobry", "Günaydın", "Goedemorgen", "Dobré ráno", "God morgon", "صباح الخير", "सुप्रभात", "早上好", "おはようございます", "좋은 아침입니다"],
    "Добрый день": ["Добрый день", "Good afternoon", "Доброго дня", "Добры дзень", "Қайырлы күн", "Guten Tag", "Bon après-midi", "Buenas tardes", "Buon pomeriggio", "Boa tarde", "Dzień dobry", "İyi günler", "Goedemiddag", "Dobré odpoledne", "God dag", "مساء الخير", "नमस्कार", "下午好", "こんにちは", "안녕하세요"],
    "Добрый вечер": ["Добрый вечер", "Good evening", "Доброго вечора", "Добры вечар", "Қайырлы кеш", "Guten Abend", "Bonsoir", "Buenas noches", "Buonasera", "Boa noite", "Dobry wieczór", "İyi akşamlar", "Goedenavond", "Dobrý večer", "God kväll", "مساء الخير", "शुभ संध्या", "晚上好", "こんばんは", "좋은 저녁입니다"],
    "Погода": ["Погода", "Weather", "Погода", "Надвор'е", "Ауа райы", "Wetter", "Météo", "Clima", "Meteo", "Clima", "Pogoda", "Hava Durumu", "Weer", "Počasí", "Väder", "الطقس", "मौसम", "天气", "天気", "날씨"],
    "Быстрые заметки": ["Быстрые заметки", "Quick Notes", "Швидкі нотатки", "Хуткія нататкі", "Жылдам жазбалар", "Notizen", "Notes rapides", "Notas rápidas", "Note rapide", "Notas rápidas", "Szybkie notatki", "Hızlı Notlar", "Snelle notities", "Rychlé poznámky", "Snabbanteckningar", "ملاحظات سريعة", "त्वरित नोट्स", "快速笔记", "クイックメモ", "빠른 메모"],
    "Фокус-таймер": ["Фокус-таймер", "Focus Timer", "Фокус-таймер", "Фокус-таймер", "Фокус таймері", "Fokus-Timer", "Minuteur", "Temporizador", "Timer Focus", "Temporizador", "Timer skupienia", "Odak Zamanlayıcı", "Focustimer", "Časovač", "Fokustimer", "مؤقت التركيز", "फोकस टाइमर", "专注计时器", "集中タイマー", "집중 타이머"],
    "Статистика MopsX": ["Статистика MopsX", "MopsX Monitor", "Монітор MopsX", "Манітор MopsX", "MopsX мониторы", "MopsX Monitor", "Moniteur MopsX", "Monitor MopsX", "Monitor MopsX", "Monitor MopsX", "Monitor MopsX", "MopsX Monitör", "MopsX Monitor", "Monitor MopsX", "MopsX Monitor", "مراقب MopsX", "MopsX मॉनिटर", "MopsX 监视器", "MopsX モニター", "MopsX 모니터"],
    "Музыкальный плеер": ["Музыкальный плеер", "Music Player", "Музичний плеєр", "Музычны плэер", "Музыка ойнатқышы", "Musikplayer", "Lecteur audio", "Reproductor", "Lettore musicale", "Player de música", "Odtwarzacz", "Müzik Çalar", "Muziekspeler", "Hudební přehrávač", "Musikspelare", "مشغل الموسيقى", "संगीत प्लेयर", "音乐播放器", "音楽プレーヤー", "음악 플레이어"],
    "Сколько людей пользуются MopsX": ["Сколько людей пользуются MopsX", "Active MopsX Users", "Скільки людей користуються MopsX", "Колькі людзей карыстаюцца MopsX", "MopsX қолданушылары", "Aktive MopsX-Nutzer", "Utilisateurs MopsX", "Usuarios de MopsX", "Utenti attivi MopsX", "Usuários do MopsX", "Użytkownicy MopsX", "Aktif MopsX Kullanıcıları", "Actieve gebruikers", "Aktivní uživatelé", "Aktiva användare", "مستخدمو MopsX", "सक्रिय MopsX उपयोगकर्ता", "MopsX 用户统计", "MopsX ユーザー数", "MopsX 사용자"],
    "Пользователей": ["Пользователей", "Users", "Користувачів", "Карыстальнікаў", "Қолданушылар", "Nutzer", "Utilisateurs", "Usuarios", "Utenti", "Usuários", "Użytkownicy", "Kullanıcılar", "Gebruikers", "Uživatelé", "Användare", "المستخدمون", "उपयोगकर्ता", "总用户", "ユーザー数", "사용자"],
    "Сегодня": ["Сегодня", "Today", "Сьогодні", "Сёння", "Бүгін", "Heute", "Aujourd'hui", "Hoy", "Oggi", "Hoje", "Dziś", "Bugün", "Vandaag", "Dnes", "Idag", "اليوم", "आज", "今日", "今日", "오늘"],
    "Новых": ["Новых", "New", "Нових", "Новых", "Жаңа", "Neu", "Nouveaux", "Nuevos", "Nuovi", "Novos", "Nowi", "Yeni", "Nieuw", "Noví", "Nya", "جدد", "नए", "新增", "新規", "신규"],
    "Страны пользователей": ["Страны пользователей", "Users by Country", "Країни користувачів", "Краіны карыстальнікаў", "Қолданушы елдері", "Länder der Nutzer", "Pays des utilisateurs", "Países de usuarios", "Paesi degli utenti", "Países dos usuários", "Kraje użytkowników", "Kullanıcı Ülkeleri", "Landen van gebruikers", "Země uživatelů", "Användarländer", "الدول", "देशों के अनुसार", "国家分布", "国別ユーザー", "국가별 사용자"],
    "Активность по дням": ["Активность по дням", "Daily Activity", "Активність по днях", "Актыўнасць па днях", "Күн сайынғы белсенділік", "Tägliche Aktivität", "Activité quotidienne", "Actividad diaria", "Attività giornaliera", "Atividade diária", "Aktywność dzienna", "Günlük Aktivite", "Dagelijkse activiteit", "Denní aktivita", "Daglig aktivitet", "النشاط اليومي", "दैनिक गतिविधि", "每日活跃", "日別アクティビティ", "일별 활동"],
    "Обновить данные": ["Обновить данные", "Refresh Data", "Оновити дані", "Абнавіць даныя", "Деректерді жаңарту", "Daten aktualisieren", "Actualiser", "Actualizar", "Aggiorna dati", "Atualizar", "Odśwież dane", "Verileri Yenile", "Vernieuwen", "Obnovit data", "Uppdatera data", "تحديث البيانات", "डेटा रीफ्रेश करें", "刷新数据", "データを更新", "새로고침"],
    "Проверить": ["Проверить", "Check", "Перевірити", "Праверыць", "Тексеру", "Prüfen", "Vérifier", "Comprobar", "Verifica", "Verificar", "Sprawdź", "Kontrol Et", "Controleren", "Zkontrolovat", "Kontrollera", "فحص", "जांचें", "检查", "確認", "확인"],
    "Скачать и обновить": ["Скачать и обновить", "Download & Update", "Завантажити й оновити", "Спампаваць і абнавіць", "Жүктеп жаңарту", "Laden & Aktualisieren", "Télécharger et MAJ", "Descargar y actualizar", "Scarica e aggiorna", "Baixar e atualizar", "Pobierz i zaktualizuj", "İndir ve Güncelle", "Downloaden & Updaten", "Stáhnout a aktualizovat", "Ladda ner & uppdatera", "تنزيل وتحديث", "डाउनलोड और अपडेट", "下载并更新", "ダウンロードして更新", "다운로드 및 업데이트"],
    "Скачать .exe в Загрузки": ["Скачать .exe в Загрузки", "Download .exe", "Завантажити .exe", "Спампаваць .exe", ".exe жүктеу", ".exe herunterladen", "Télécharger .exe", "Descargar .exe", "Scarica .exe", "Baixar .exe", "Pobierz .exe", ".exe İndir", ".exe downloaden", "Stáhnout .exe", "Ladda ner .exe", "تنزيل .exe", ".exe डाउनलोड करें", "下载 .exe 安装包", ".exe をダウンロード", ".exe 다운로드"],
    "Настройки": ["Настройки", "Settings", "Налаштування", "Налады", "Баптаулар", "Einstellungen", "Paramètres", "Ajustes", "Impostazioni", "Configurações", "Ustawienia", "Ayarlar", "Instellingen", "Nastavení", "Inställningar", "الإعدادات", "सेटिंग्स", "设置", "設定", "설정"],
    "Настройки браузера": ["Настройки браузера", "Browser Settings", "Налаштування браузера", "Налады браўзера", "Браузер баптаулары", "Browser-Einstellungen", "Paramètres du navigateur", "Ajustes del navegador", "Impostazioni browser", "Configurações", "Ustawienia przeglądarki", "Tarayıcı Ayarları", "Browserinstellingen", "Nastavení prohlížeče", "Webbläsarinställningar", "إعدادات المتصفح", "ब्राउज़र सेटिंग्स", "浏览器设置", "ブラウザ設定", "브라우저 설정"],
    "Основные": ["Основные", "General", "Основні", "Асноўныя", "Негізгі", "Allgemein", "Général", "General", "Generale", "Geral", "Ogólne", "Genel", "Algemeen", "Obecné", "Allmänt", "عام", "सामान्य", "常规", "一般", "일반"],
    "Новая вкладка и макет": ["Новая вкладка и макет", "New Tab & Layout", "Нова вкладка і макет", "Новая ўкладка і макет", "Жаңа қойынды", "Neuer Tab & Layout", "Nouvel onglet", "Nueva pestaña", "Nuova scheda", "Nova guia", "Nowa karta i układ", "Yeni Sekme ve Düzen", "Nieuw tabblad", "Nová karta", "Ny flik", "تبويب جديد", "नया टैब और लेआउट", "新标签页与布局", "新しいタブと配置", "새 탭 및 레이아웃"],
    "Поиск": ["Поиск", "Search", "Пошук", "Пошук", "Іздеу", "Suche", "Recherche", "Búsqueda", "Ricerca", "Pesquisa", "Szukaj", "Arama", "Zoeken", "Vyhledávání", "Sök", "البحث", "खोज", "搜索", "検索", "검색"],
    "Приватность и защита": ["Приватность и защита", "Privacy & Shield", "Приватність і захист", "Прыватнасць і абарона", "Құпиялылық", "Datenschutz", "Confidentialité", "Privacidad", "Privacy", "Privacidade", "Prywatność", "Gizlilik", "Privacy", "Soukromí", "Sekretess", "الخصوصية", "गोपनीयता", "隐私与保护", "プライバシー", "개인정보 보호"],
    "Обновления и отладка": ["Обновления и отладка", "Updates & Info", "Оновлення і налагодження", "Абнаўленні і адладка", "Жаңартулар", "Updates & Info", "Mises à jour", "Actualizaciones", "Aggiornamenti", "Atualizações", "Aktualizacje", "Güncellemeler", "Updates", "Aktualizace", "Uppdateringar", "التحديثات", "अपडेट", "更新与调试", "アップデート", "업데이트 및 정보"],
    "Плагины и скрипты": ["Плагины и скрипты", "Plugins & Scripts", "Плагіни і скрипти", "Плагіны і скрыпты", "Плагиндер", "Plugins & Skripte", "Extensions & Scripts", "Plugins y scripts", "Plugin e script", "Plugins e scripts", "Wtyczki i skrypty", "Eklentiler", "Plug-ins & Scripts", "Doplňky", "Tillägg", "الإضافات", "प्लगइन्स", "插件与脚本", "プラグイン", "플러그인"],
    "Сохранить": ["Сохранить", "Save", "Зберегти", "Захаваць", "Сақтау", "Speichern", "Enregistrer", "Guardar", "Salva", "Salvar", "Zapisz", "Kaydet", "Opslaan", "Uložit", "Spara", "حفظ", "सहेजें", "保存", "保存", "저장"],
    "Очистить": ["Очистить", "Clear", "Очистити", "Ачысціць", "Тазалау", "Leeren", "Effacer", "Limpiar", "Pulisci", "Limpar", "Wyczyść", "Temizle", "Wissen", "Vymazat", "Rensa", "مسح", "साफ़ करें", "清除", "クリア", "지우기"],
    "Перейти": ["Перейти", "Go", "Перейти", "Перайсці", "Өту", "Los", "Aller", "Ir", "Vai", "Ir", "Idź", "Git", "Ga", "Přejít", "Gå", "انتقال", "जाएं", "前往", "移動", "이동"],
    "Заблокировано сегодня:": ["Заблокировано сегодня:", "Blocked today:", "Заблоковано сьогодні:", "Заблакавана сёння:", "Бүгін бұғатталды:", "Heute blockiert:", "Bloqués aujourd'hui :", "Bloqueados hoy:", "Bloccati oggi:", "Bloqueados hoje:", "Zablokowano dziś:", "Bugün engellenen:", "Vandaag geblokkeerd:", "Dnes blokováno:", "Blockerat idag:", "محظور اليوم:", "आज अवरुद्ध:", "今日已拦截：", "本日のブロック数：", "오늘 차단됨:"]
  };

  function getLang() {
    try {
      const c = localStorage.getItem(STORAGE_KEY) || "ru";
      return CODE_IDX[c] !== undefined ? c : "ru";
    } catch {
      return "ru";
    }
  }

  function getLangObj(code) {
    return LANGS.find((l) => l.code === code) || LANGS[0];
  }

  function setLang(code) {
    const valid = CODE_IDX[code] !== undefined ? code : "ru";
    try { localStorage.setItem(STORAGE_KEY, valid); } catch {}
    const obj = getLangObj(valid);
    document.documentElement.lang = valid;
    document.documentElement.dir = obj.dir;
    return valid;
  }

  function t(ruKey) {
    const lang = getLang();
    const row = PHRASES[ruKey];
    if (!row) return ruKey;
    const idx = CODE_IDX[lang];
    return (row[idx] !== undefined && row[idx] !== "") ? row[idx] : (row[1] || ruKey);
  }

  function applyDom(root = document.body) {
    if (!root) return;
    const lang = getLang();
    const obj = getLangObj(lang);
    document.documentElement.lang = lang;
    document.documentElement.dir = obj.dir;

    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, null);
    let node;
    while ((node = walker.nextNode())) {
      const p = node.parentElement;
      if (!p || p.tagName === "SCRIPT" || p.tagName === "STYLE" || p.tagName === "CODE" || p.tagName === "TEXTAREA") continue;
      if (node._i18nOrig === undefined) {
        node._i18nOrig = node.nodeValue;
      }
      const raw = node._i18nOrig;
      const trimmed = raw.trim();
      if (!trimmed) continue;
      if (PHRASES[trimmed]) {
        const translated = t(trimmed);
        node.nodeValue = raw.replace(trimmed, translated);
      }
    }

    root.querySelectorAll("[placeholder]").forEach((el) => {
      if (!el.dataset.i18nOrigPh) el.dataset.i18nOrigPh = el.getAttribute("placeholder") || "";
      const orig = el.dataset.i18nOrigPh;
      if (PHRASES[orig]) el.setAttribute("placeholder", t(orig));
    });
    root.querySelectorAll("[title]").forEach((el) => {
      if (!el.dataset.i18nOrigTitle) el.dataset.i18nOrigTitle = el.getAttribute("title") || "";
      const orig = el.dataset.i18nOrigTitle;
      if (PHRASES[orig]) el.setAttribute("title", t(orig));
    });
    root.querySelectorAll("[aria-label]").forEach((el) => {
      if (!el.dataset.i18nOrigAria) el.dataset.i18nOrigAria = el.getAttribute("aria-label") || "";
      const orig = el.dataset.i18nOrigAria;
      if (PHRASES[orig]) el.setAttribute("aria-label", t(orig));
    });
  }

  window.mopsI18n = {
    LANGS,
    getLang,
    setLang,
    getLocale: () => getLangObj(getLang()).locale,
    t,
    applyDom
  };
})();
