const STORAGE_KEY = 'gelisim_paneli_v2';
    const THEME_KEY = 'gelisim_paneli_theme';
    const ACCOUNTS_KEY = 'gelisim_paneli_accounts_v1';
    const SESSION_KEY = 'gelisim_paneli_session_v1';

    // İsteğe bağlı: Çoklu cihaz (bulut) eşitlemesi için ücretsiz Firebase bilgilerini buraya ekleyebilirsin.
    // Çoklu cihaz (bulut) eşitlemesi için Firebase Console'dan aldığın ayarları buraya yapıştır:
    const FIREBASE_CONFIG = null;
    /* Örnek:
    const FIREBASE_CONFIG = {
      apiKey: "AIza...",
      authDomain: "proje-adin.firebaseapp.com",
      projectId: "proje-adin",
      storageBucket: "proje-adin.appspot.com",
      messagingSenderId: "1234567890",
      appId: "1:1234567890:web:abcdef"
    };
    */

    let fbAuth = null;
    let fbDb = null;
    let cloudSyncTimer = null;
    const isCloudEnabled = () => !!(FIREBASE_CONFIG && FIREBASE_CONFIG.apiKey && window.firebase && firebase.auth && firebase.firestore);

    function usernameToSlug(name) {
      const trMap = { 'ç': 'c', 'ğ': 'g', 'ı': 'i', 'i': 'i', 'ö': 'o', 'ş': 's', 'ü': 'u' };
      return String(name || '')
        .trim()
        .toLocaleLowerCase('tr-TR')
        .replace(/[çğıöşü]/g, (ch) => trMap[ch] || ch)
        .replace(/[^a-z0-9._-]/g, '_');
    }

    function usernameToEmail(name) {
      return `${usernameToSlug(name)}@gelisim-paneli.app`;
    }

    function initFirebase() {
      if (!isCloudEnabled()) return false;
      try {
        if (!firebase.apps.length) {
          firebase.initializeApp(FIREBASE_CONFIG);
        }
        fbAuth = firebase.auth();
        fbDb = firebase.firestore();
        const noteEl = document.getElementById('auth-cloud-hint');
        if (noteEl) {
          noteEl.innerHTML = '<strong class="text-blue-400">Bulut eşitleme aktif:</strong> Hesabınla giriş yaptığında tüm verilerin telefon ve bilgisayarda otomatik eşitlenir. Aynı kullanıcı adı ikinci kez alınamaz.';
        }
        fbAuth.onAuthStateChanged(async (user) => {
          if (user) {
            const cur = getCurrentUser();
            if (cur.uid !== user.uid) {
              try {
                const snap = await fbDb.collection('users').doc(user.uid).get();
                if (snap.exists && snap.data() && snap.data().state) {
                  const data = snap.data();
                  setCurrentUser({ username: data.displayName || cur.username || 'Kullanıcı', uid: user.uid, isGuest: false });
                  state = normalizeState(data.state);
                  localStorage.setItem(getActiveStorageKey(), JSON.stringify(state));
                  render();
                }
              } catch (err) {
                console.warn('Bulut verisi alınamadı:', err);
              }
            }
          }
        });
        return true;
      } catch (e) {
        console.warn('Firebase başlatılamadı:', e);
        return false;
      }
    }

    function pushStateToCloudImmediate(uid, displayName, payloadState) {
      if (!fbDb || !uid) return Promise.resolve();
      return fbDb.collection('users').doc(uid).set({
        displayName: displayName || null,
        state: payloadState,
        updatedAt: Date.now(),
      }, { merge: true }).catch((e) => console.warn('Bulut kaydı başarısız:', e));
    }

    function scheduleCloudSync() {
      if (!fbAuth || !fbDb) return;
      const cur = getCurrentUser();
      const user = fbAuth.currentUser;
      if (!user || cur.isGuest) return;
      if (cloudSyncTimer) clearTimeout(cloudSyncTimer);
      cloudSyncTimer = setTimeout(() => {
        pushStateToCloudImmediate(user.uid, cur.username, state);
      }, 800);
    }

    function findLocalMigrationData(usernameKey) {
      try {
        const userKey = `${STORAGE_KEY}_user_${usernameKey}`;
        const rawUser = localStorage.getItem(userKey);
        if (rawUser) {
          const parsed = normalizeState(JSON.parse(rawUser));
          if (parsed.goals.length > 0 || (parsed.totalXp || 0) > 0) return parsed;
        }
        const rawGuest = localStorage.getItem(STORAGE_KEY);
        if (rawGuest) {
          const parsedGuest = normalizeState(JSON.parse(rawGuest));
          if (parsedGuest.goals.length > 0 || (parsedGuest.totalXp || 0) > 0) return parsedGuest;
        }
      } catch (e) {}
      return null;
    }

    let authMode = 'login';

    function getCurrentUser() {
      try {
        const raw = localStorage.getItem(SESSION_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && parsed.username) return parsed;
        }
      } catch (e) {}
      return { username: null, isGuest: true };
    }

    function setCurrentUser(userObj) {
      try {
        localStorage.setItem(SESSION_KEY, JSON.stringify(userObj));
      } catch (e) {}
    }

    function getActiveStorageKey() {
      const user = getCurrentUser();
      if (user.isGuest || !user.username) return STORAGE_KEY;
      return `${STORAGE_KEY}_user_${user.username.toLocaleLowerCase('tr-TR')}`;
    }

    function loadAccounts() {
      try {
        return JSON.parse(localStorage.getItem(ACCOUNTS_KEY) || '{}') || {};
      } catch (e) {
        return {};
      }
    }

    function saveAccounts(accs) {
      try {
        localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(accs));
      } catch (e) {}
    }

    function hashPassword(pw) {
      let h = 5381;
      const str = String(pw || '');
      for (let i = 0; i < str.length; i += 1) {
        h = ((h << 5) + h) + str.charCodeAt(i);
      }
      return String(h >>> 0);
    }

    function getTheme() {
      try {
        return localStorage.getItem(THEME_KEY) === 'light' ? 'light' : 'dark';
      } catch (e) {
        return 'dark';
      }
    }

    function applyTheme(theme) {
      const html = document.documentElement;
      const iconWrap = document.getElementById('theme-icon-wrap');
      const label = document.getElementById('theme-label');
      if (theme === 'light') {
        html.classList.remove('dark');
        html.classList.add('light');
        if (iconWrap) iconWrap.innerHTML = '<i data-lucide="moon" class="w-4 h-4"></i>';
        if (label) label.textContent = 'Koyu Tema';
      } else {
        html.classList.remove('light');
        html.classList.add('dark');
        if (iconWrap) iconWrap.innerHTML = '<i data-lucide="sun" class="w-4 h-4"></i>';
        if (label) label.textContent = 'Açık Tema';
      }
      try {
        localStorage.setItem(THEME_KEY, theme);
      } catch (e) {}
    }
    let activeTab = 'dashboard';
    let questFilter = 'all';
    let questCategoryFilter = 'all';
    let editingGoalId = null;
    let radarChartInstance = null;
    let archetypeRadarInstance = null;
    let simRadarInstance = null;
    let progressChartInstance = null;
    let progressRadarInstance = null;
    let tallyRange = 'yearly';
    let chartRange = 'weekly';
    let simBackup = null;
    let simGoalInputs = {};
    let simSelectedGoals = {};
    let questSelectedDate = null;
    let draggedGoalId = null;
    const expandedCategoryIds = new Set();
    let questsSubTab = 'goals'; // 'goals' | 'categories'
    let progressSubTab = 'stats'; // 'stats' | 'analysis'

    function parseIsoDate(iso) {
      if (!iso || typeof iso !== 'string') {
        const d = new Date();
        d.setHours(0, 0, 0, 0);
        return d;
      }
      const parts = iso.split('-').map(Number);
      const d = new Date(parts[0], (parts[1] || 1) - 1, parts[2] || 1);
      d.setHours(0, 0, 0, 0);
      return d;
    }

    function formatIsoDate(d) {
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    }

    function formatDateTr(iso) {
      const d = parseIsoDate(iso);
      return `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}.${d.getFullYear()}`;
    }

    function getWeekStartIso(iso) {
      const d = parseIsoDate(iso);
      const dow = (d.getDay() + 6) % 7; // Pzt=0 ... Paz=6
      d.setDate(d.getDate() - dow);
      return formatIsoDate(d);
    }

    function getWeekDaysIso(iso) {
      const mon = parseIsoDate(getWeekStartIso(iso));
      const out = [];
      for (let i = 0; i < 7; i += 1) {
        const d = new Date(mon);
        d.setDate(mon.getDate() + i);
        out.push(formatIsoDate(d));
      }
      return out;
    }

    function getCurrentWeekDates() {
      const now = new Date();
      now.setHours(0, 0, 0, 0);
      const dow = (now.getDay() + 6) % 7;
      const mon = new Date(now);
      mon.setDate(now.getDate() - dow);
      const out = [];
      for (let i = 0; i < 7; i += 1) {
        const d = new Date(mon);
        d.setDate(mon.getDate() + i);
        out.push(d);
      }
      return out;
    }

    function getCurrentMonthDates() {
      const now = new Date();
      const y = now.getFullYear();
      const m = now.getMonth();
      const last = new Date(y, m + 1, 0).getDate();
      const out = [];
      for (let day = 1; day <= last; day += 1) {
        const d = new Date(y, m, day);
        d.setHours(0, 0, 0, 0);
        out.push(d);
      }
      return out;
    }

    function defaultState() {
      return {
        simDay: 1,
        totalXp: 0,
        globalStreak: 0,
        lastAllCompletedDay: null,
        categories: [],
        goals: [],
        lastActiveDate: null,
        dayHistory: {},
        dayGoalHistory: {},
        dayGoalCompleted: {},
        logs: [
          { id: 'l-1', day: 1, type: 'info', text: 'Panel hazır. İlk hedefini ekleyerek başlayabilirsin.' },
        ],
      };
    }

    function normalizeState(raw) {
      if (!raw || !Array.isArray(raw.categories) || !Array.isArray(raw.goals)) {
        return defaultState();
      }
      if (typeof raw.globalStreak !== 'number') raw.globalStreak = 0;
      if (typeof raw.lastAllCompletedDay === 'undefined') raw.lastAllCompletedDay = null;
      if (!raw.dayHistory || typeof raw.dayHistory !== 'object') raw.dayHistory = {};
      if (!raw.dayGoalHistory || typeof raw.dayGoalHistory !== 'object') raw.dayGoalHistory = {};
      if (!raw.dayGoalCompleted || typeof raw.dayGoalCompleted !== 'object') raw.dayGoalCompleted = {};
      const curDay = typeof raw.simDay === 'number' ? raw.simDay : 1;
      raw.categories = raw.categories.map((c) => ({
        ...c,
        maxDaysSameTarget: typeof c.maxDaysSameTarget === 'number' ? c.maxDaysSameTarget : 0,
        lastTargetIncreaseDay: typeof c.lastTargetIncreaseDay === 'number' ? c.lastTargetIncreaseDay : curDay,
      }));
      raw.goals = raw.goals.map((g) => ({
        ...g,
        subtitle: typeof g.subtitle === 'string' ? g.subtitle : '',
        totalLogged: typeof g.totalLogged === 'number' ? g.totalLogged : (g.progress || 0),
        targetChangedOnDay: typeof g.targetChangedOnDay === 'number' ? g.targetChangedOnDay : curDay,
      }));
      // Daha önce silinmiş hedeflerden kalan sahipsiz ilerleme izlerini açılışta otomatik temizle
      if (raw.goals.length === 0) {
        raw.dayHistory = {};
        raw.dayGoalHistory = {};
        raw.dayGoalCompleted = {};
        raw.globalStreak = 0;
        raw.totalXp = 0;
        raw.lastAllCompletedDay = null;
      } else {
        const validGoalIds = new Set(raw.goals.map((g) => g.id));
        Object.keys(raw.dayGoalHistory).forEach((dateKey) => {
          const dayMap = raw.dayGoalHistory[dateKey];
          if (!dayMap || typeof dayMap !== 'object') {
            delete raw.dayGoalHistory[dateKey];
            return;
          }
          Object.keys(dayMap).forEach((gid) => {
            if (!validGoalIds.has(gid)) delete dayMap[gid];
          });
          if (Object.keys(dayMap).length === 0) delete raw.dayGoalHistory[dateKey];
        });
        Object.keys(raw.dayGoalCompleted).forEach((dateKey) => {
          const cmap = raw.dayGoalCompleted[dateKey];
          if (!cmap || typeof cmap !== 'object') {
            delete raw.dayGoalCompleted[dateKey];
            return;
          }
          Object.keys(cmap).forEach((gid) => {
            if (!validGoalIds.has(gid)) delete cmap[gid];
          });
          if (Object.keys(cmap).length === 0) delete raw.dayGoalCompleted[dateKey];
        });
        // Herhangi bir tarihte aktif hedeflerin tamamlanma sayısı yoksa eski sıfırlanmamış çetele kalıntısını temizle
        Object.keys(raw.dayHistory).forEach((dateKey) => {
          if ((raw.dayHistory[dateKey] || 0) <= 0) delete raw.dayHistory[dateKey];
        });
      }

      // Gerçek takvim gününe göre otomatik günlük / haftalık sıfırlama
      const todayKey = formatIsoDate(new Date());
      if (!raw.lastActiveDate || typeof raw.lastActiveDate !== 'string') {
        raw.lastActiveDate = todayKey;
      } else if (raw.lastActiveDate !== todayKey) {
        const diffDays = Math.max(1, Math.round((parseIsoDate(todayKey) - parseIsoDate(raw.lastActiveDate)) / 86400000));
        const weekChanged = getWeekStartIso(raw.lastActiveDate) !== getWeekStartIso(todayKey);
        const prevSimDay = typeof raw.simDay === 'number' ? raw.simDay : 1;
        raw.simDay = prevSimDay + diffDays;
        // Dünün tüm günlük hedefleri tamamlanmadıysa veya birden fazla gün atlandıysa seriyi sıfırla
        if (diffDays > 1 || raw.lastAllCompletedDay !== prevSimDay) {
          raw.globalStreak = 0;
        }
        raw.goals.forEach((g) => {
          if (g.frequency === 'daily' || (g.frequency === 'weekly' && weekChanged)) {
            g.progress = 0;
            g.completedOnDay = null;
            g.lastAddedOnComplete = 0;
            g.lastProgressBeforeComplete = 0;
            g.lastPowerGainApplied = 0;
          }
        });
        raw.lastActiveDate = todayKey;
      }

      // Mevcut gün için completedOnDay işaretlerini dayGoalCompleted ile senkronla
      if (raw.goals.length > 0) {
        raw.goals.forEach((g) => {
          if (g.completedOnDay === raw.simDay) {
            if (!raw.dayGoalCompleted[todayKey]) raw.dayGoalCompleted[todayKey] = {};
            raw.dayGoalCompleted[todayKey][g.id] = true;
          }
        });
        raw.globalStreak = computeStreakForState(raw);
      }
      return raw;
    }

    function loadState() {
      try {
        const key = getActiveStorageKey();
        const raw = localStorage.getItem(key);
        if (raw) {
          return normalizeState(JSON.parse(raw));
        }
      } catch (e) {
        console.warn('localStorage okunamadı:', e);
      }
      return defaultState();
    }

    let state = loadState();

    function saveState() {
      try {
        localStorage.setItem(getActiveStorageKey(), JSON.stringify(state));
      } catch (e) {
        console.warn('localStorage yazılamadı:', e);
      }
      scheduleCloudSync();
    }

    function syncDailyRolloverIfNeeded() {
      const todayKey = formatIsoDate(new Date());
      if (state.lastActiveDate !== todayKey) {
        state = normalizeState(state);
        updateGlobalStreakOnChange();
        saveState();
      }
    }

    function isGoalCompletedOnDate(goal, dateKey) {
      const todayKey = getTodayIso();
      if (dateKey === todayKey) {
        return goal.completedOnDay === state.simDay || Boolean(state.dayGoalCompleted && state.dayGoalCompleted[dateKey] && state.dayGoalCompleted[dateKey][goal.id]);
      }
      if (goal.frequency === 'weekly') {
        const weekDays = getWeekDaysIso(dateKey);
        return weekDays.some((dk) => Boolean(state.dayGoalCompleted && state.dayGoalCompleted[dk] && state.dayGoalCompleted[dk][goal.id]));
      }
      return Boolean(state.dayGoalCompleted && state.dayGoalCompleted[dateKey] && state.dayGoalCompleted[dateKey][goal.id]);
    }

    function getGoalProgressOnDate(goal, dateKey) {
      const todayKey = getTodayIso();
      if (dateKey === todayKey) return goal.progress || 0;
      const dayMap = state.dayGoalHistory && state.dayGoalHistory[dateKey];
      if (dayMap && typeof dayMap[goal.id] === 'number') return dayMap[goal.id];
      return 0;
    }

    function setGoalCompletedFlag(goalId, dateKey, isDone) {
      if (!state.dayGoalCompleted) state.dayGoalCompleted = {};
      if (isDone) {
        if (!state.dayGoalCompleted[dateKey]) state.dayGoalCompleted[dateKey] = {};
        state.dayGoalCompleted[dateKey][goalId] = true;
      } else if (state.dayGoalCompleted[dateKey]) {
        delete state.dayGoalCompleted[dateKey][goalId];
        if (Object.keys(state.dayGoalCompleted[dateKey]).length === 0) delete state.dayGoalCompleted[dateKey];
      }
    }

    function getEffectiveDayCount(dateKey) {
      // Her gün için: o gün tamamlanan günlük hedefler + o haftanın herhangi bir gününde tamamlanan haftalık hedefler
      if (!state.goals || state.goals.length === 0) return 0;
      const weekDays = getWeekDaysIso(dateKey);
      let count = 0;
      state.goals.forEach((g) => {
        if (g.frequency === 'weekly') {
          const doneThisWeek = weekDays.some((dk) => Boolean(state.dayGoalCompleted && state.dayGoalCompleted[dk] && state.dayGoalCompleted[dk][g.id]));
          if (doneThisWeek) count += 1;
        } else {
          if (state.dayGoalCompleted && state.dayGoalCompleted[dateKey] && state.dayGoalCompleted[dateKey][g.id]) count += 1;
        }
      });
      // Eski dayGoalCompleted kaydı olmayan günler için legacy dayHistory fallback
      if (count === 0 && state.dayHistory && state.dayHistory[dateKey] > 0 && !(state.dayGoalCompleted && state.dayGoalCompleted[dateKey])) {
        return state.dayHistory[dateKey];
      }
      return count;
    }

    function getEffectiveDayCountForHistory(dateKey) {
      return getEffectiveDayCount(dateKey);
    }

    function getTodayIso() {
      const d = new Date();
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    }

    function uid(prefix) {
      return `${prefix}-${Math.random().toString(36).slice(2, 9)}`;
    }

    function escapeHtml(str) {
      return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
    }

    function formatNumber(n) {
      return Number(n || 0).toLocaleString('tr-TR', { maximumFractionDigits: 1 });
    }

    function showToast(message) {
      const container = document.getElementById('toast-container');
      const el = document.createElement('div');
      el.className = 'pointer-events-auto border border-[#2a4369] bg-[#0d1626] text-slate-200 rounded-lg px-3.5 py-2.5 text-xs font-medium transition-all duration-200 translate-y-2 opacity-0';
      el.textContent = message;
      container.appendChild(el);
      requestAnimationFrame(() => {
        el.classList.remove('translate-y-2', 'opacity-0');
      });
      setTimeout(() => {
        el.classList.add('opacity-0', 'translate-y-2');
        setTimeout(() => el.remove(), 250);
      }, 2800);
    }

    function addLog(text, type = 'info') {
      state.logs.unshift({ id: uid('log'), day: state.simDay, type, text });
      if (state.logs.length > 80) state.logs.length = 80;
    }

    function getCategory(id) {
      return state.categories.find((c) => c.id === id);
    }

    // Radar grafiğinde ve Genel Skor hesabında yalnızca en az 1 hedefi olan kategoriler köşe olur
    function getActiveCategories() {
      return state.categories.filter((c) => state.goals.some((g) => g.categoryId === c.id));
    }

    const CATEGORY_KEYWORDS = {
      'Zihin': ['kitap', 'okuma', 'felsefe', 'tarih', 'belgesel', 'araştırma', 'düşünme', 'bilim', 'hafıza', 'bulmaca', 'satranç', 'makale'],
      'Yazılım': ['kod', 'yazılım', 'program', 'proje', 'algoritma', 'python', 'javascript', 'html', 'css', 'react', 'uygulama', 'api', 'sql', 'git', 'debug', 'web'],
      'Fiziksel': ['spor', 'koşu', 'yürüyüş', 'gym', 'fitness', 'antrenman', 'şınav', 'mekik', 'ağırlık', 'yüzme', 'bisiklet', 'yoga', 'esneme', 'adım', 'kardiyo', 'futbol', 'basketbol', 'voleybol'],
      'Disiplin': ['odak', 'pomodoro', 'erken kalk', 'rutin', 'planlama', 'ajanda', 'alışkanlık', 'soğuk duş', 'ekran süresi', 'detoks', 'zaman yönetimi'],
      'Yaratıcılık': ['tasarım', 'çizim', 'eskiz', 'fikir', 'hikaye', 'kurgu', 'montaj', 'fotoğraf', 'video', 'blog', 'yazı yaz', 'resim', 'seramik'],
      'Yabancı Dil': ['ingilizce', 'almanca', 'ispanyolca', 'fransızca', 'japonca', 'korece', 'kelime ezber', 'grammar', 'gramer', 'listening', 'speaking', 'reading', 'çeviri', 'yabancı dil'],
      'İletişim': ['sunum', 'konuşma', 'toplantı', 'diyalog', 'diksiyon', 'hitabet', 'münazara', 'networking', 'iletişim'],
      'Finans': ['bütçe', 'tasarruf', 'yatırım', 'harcama', 'birikim', 'gelir', 'borsa', 'hisse', 'muhasebe', 'fatura', 'ekonomi', 'kripto', 'borç'],
      'Sağlık': ['su iç', 'vitamin', 'doktor', 'diş', 'sağlık', 'kontrol', 'check-up', 'postür', 'duruş'],
      'Beslenme': ['beslenme', 'diyet', 'sebze', 'meyve', 'protein', 'kalori', 'kahvaltı', 'öğün', 'şekersiz', 'yemek yap', 'yemek pişir', 'su tüket'],
      'Uyku & Dinlenme': ['uyku', 'erken yat', 'dinlen', 'meditasyon', 'nefes', 'farkındalık', 'stres', 'esneklik', 'masaj', 'şekerleme'],
      'Kariyer': ['kariyer', 'mülakat', 'terfi', 'portföy', 'linkedin', 'staj', 'iş başvuru', 'sertifika', 'freelance', 'müşteri', 'özgeçmiş', 'cv'],
      'Akademik': ['ders', 'ödev', 'sınav', 'test çöz', 'soru çöz', 'matematik', 'fizik', 'kimya', 'biyoloji', 'edebiyat', 'üniversite', 'vize', 'final', 'kpss', 'yks', 'tyt', 'ayt'],
      'Müzik': ['müzik', 'gitar', 'piyano', 'bağlama', 'keman', 'bateri', 'şarkı', 'nota', 'solfej', 'beste', 'vokal', 'enstrüman'],
      'Sosyal': ['arkadaş', 'aile', 'buluşma', 'etkinlik', 'sohbet', 'gönüllü', 'topluluk', 'ziyaret', 'akşam yemeği', 'misafir'],
      'Hobi': ['oyun', 'film', 'dizi', 'kamp', 'koleksiyon', 'bahçe', 'maket', 'origami', 'örgü', 'hobi', 'el işi'],
      'Ev & Yaşam': ['temizlik', 'çamaşır', 'bulaşık', 'alışveriş', 'tamir', 'bakım', 'düzenle', 'arşiv', 'mutfak', 'market', 'oda topla', 'ütü'],
      'Teknoloji': ['donanım', 'siber', 'ağ', 'linux', 'bulut', 'yapay zeka', 'robotik', 'elektronik', 'blender', '3d'],
      'Edebiyat': ['roman', 'şiir', 'deneme', 'öykü', 'kütüphane', 'kitap özeti', 'dergi', 'gazete'],
      'Seyahat & Doğa': ['seyahat', 'gezi', 'rota', 'doğa', 'tırmanış', 'piknik', 'müze', 'keşif', 'manzara'],
    };

    function matchesKeywordSafe(text, kw) {
      // Kısa kelimelerin başka kelimelerin içinde yanlış eşleşmesini önle
      const escaped = kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      if (kw.length <= 4 && !kw.includes(' ')) {
        const re = new RegExp(`(^|[^a-zçğıöşü0-9])${escaped}($|[^a-zçğıöşü0-9])`, 'i');
        return re.test(text);
      }
      return text.includes(kw);
    }

    function detectCategoryName(title) {
      const text = String(title || '').toLocaleLowerCase('tr-TR').trim();
      if (!text) return 'Genel';

      // 1. Kullanıcının mevcut kategorilerinde birebir ad eşleşmesi
      for (const cat of state.categories) {
        const cname = cat.name.toLocaleLowerCase('tr-TR');
        if (matchesKeywordSafe(text, cname)) return cat.name;
      }

      // 2. Genişletilmiş Türkçe anahtar kelime sözlüğü
      let bestName = null;
      let bestScore = 0;
      for (const [catName, kwList] of Object.entries(CATEGORY_KEYWORDS)) {
        let score = 0;
        for (const kw of kwList) {
          if (matchesKeywordSafe(text, kw)) {
            score += kw.length >= 6 ? 3 : kw.includes(' ') ? 3 : 2;
          }
        }
        if (score > bestScore) {
          bestScore = score;
          bestName = catName;
        }
      }
      return bestName || 'Genel';
    }

    function autoDetectCategory(title) {
      const targetName = detectCategoryName(title);
      return state.categories.find((c) => c.name.toLocaleLowerCase('tr-TR') === targetName.toLocaleLowerCase('tr-TR')) || null;
    }

    function getOverallPower() {
      const active = getActiveCategories();
      if (!active.length) return 0;
      const sum = active.reduce((acc, c) => acc + c.power, 0);
      return Math.round((sum / active.length) * 10) / 10;
    }

    function xpNeededForLevel() {
      // Genel Skor, Seviye ve Kademe skalasının aynı oranda artması için sabit 100 TP / seviye
      return 100;
    }

    function getLevelInfo(totalXp) {
      let xp = Math.max(0, Math.round(totalXp || 0));
      let level = 0;
      let needed = xpNeededForLevel(1);
      while (level < 100 && xp >= needed) {
        xp -= needed;
        level += 1;
        needed = xpNeededForLevel(level + 1);
      }
      if (level >= 100) {
        return { level: 100, current: needed, needed, pct: 100 };
      }
      return { level, current: xp, needed, pct: Math.round((xp / Math.max(1, needed)) * 100) };
    }

    function getPlayerLevel() {
      return getLevelInfo(state.totalXp || 0).level;
    }

    function getXpProgress() {
      return getLevelInfo(state.totalXp || 0);
    }

    function getRank(score) {
      // 0 = F-, 1-100 arası tam 5'er seviyelik 20 eşit dilim (birebir doğru orantılı)
      const s = Math.max(0, Math.min(100, Number(score || 0)));
      if (s >= 96) return { code: 'S+', label: 'Zirve' };
      if (s >= 91) return { code: 'S', label: 'Çok İleri' };
      if (s >= 86) return { code: 'S-', label: 'Üst Düzey' };
      if (s >= 81) return { code: 'A+', label: 'İleri' };
      if (s >= 76) return { code: 'A', label: 'İleri' };
      if (s >= 71) return { code: 'A-', label: 'İleri' };
      if (s >= 66) return { code: 'B+', label: 'Güçlü' };
      if (s >= 61) return { code: 'B', label: 'Güçlü' };
      if (s >= 56) return { code: 'B-', label: 'Güçlü' };
      if (s >= 51) return { code: 'C+', label: 'Gelişmekte' };
      if (s >= 46) return { code: 'C', label: 'Gelişmekte' };
      if (s >= 41) return { code: 'C-', label: 'Gelişmekte' };
      if (s >= 36) return { code: 'D+', label: 'Başlangıç' };
      if (s >= 31) return { code: 'D', label: 'Başlangıç' };
      if (s >= 26) return { code: 'D-', label: 'Başlangıç' };
      if (s >= 21) return { code: 'E+', label: 'Temel' };
      if (s >= 16) return { code: 'E', label: 'Temel' };
      if (s >= 11) return { code: 'E-', label: 'Temel' };
      if (s >= 6)  return { code: 'F+', label: 'Alt' };
      if (s >= 1)  return { code: 'F', label: 'Alt' };
      return { code: 'F-', label: 'Başlangıç Altı' };
    }

    function getDaysIdle(cat) {
      return Math.max(0, state.simDay - cat.lastCompletedDay);
    }

    function computeArchetype() {
      const cats = [...getActiveCategories()];
      if (!cats.length) {
        return {
          name: 'Henüz Belirlenmedi',
          subtitle: 'Kategori verisi bekleniyor',
          description: 'Kişilik profilinin oluşturulabilmesi için en az bir kategori eklemelisin.',
          strengths: [],
          attention: 'Kategori eklenmemiş.',
          advice: 'Kategoriler sekmesinden ilk başlığını oluştur.',
          balanceScore: 0,
          decayingCats: [],
        };
      }

      const sorted = cats.sort((a, b) => b.power - a.power);
      const top = sorted[0];
      const second = sorted[1] || top;
      const weakest = sorted[sorted.length - 1];
      const avg = getOverallPower();
      const variance = cats.reduce((acc, c) => acc + Math.pow(c.power - avg, 2), 0) / cats.length;
      const stdDev = Math.sqrt(variance);
      const balanceScore = Math.max(0, Math.min(100, Math.round(100 - stdDev * 2.1)));
      const decayingCats = cats.filter((c) => getDaysIdle(c) >= 3);

      const t1 = top.name.toLocaleLowerCase('tr-TR');
      const t2 = second.name.toLocaleLowerCase('tr-TR');
      const pair = `${t1} ${t2}`;

      let name = 'Dengeli Gelişimci';
      let subtitle = 'Çok yönlü ve tutarlı ilerleme';
      let description = 'Hedeflerini tek bir alana sıkıştırmadan birden fazla kategoride eşzamanlı ilerletiyorsun. Uzun vadeli alışkanlık kurma eğilimin güçlü.';

      if (avg < 35) {
        name = 'Rutin Oluşturma Aşamasında';
        subtitle = 'Başlangıç ve keşif dönemi';
        description = 'Puanlar henüz başlangıç bandında. Küçük ama her gün tekrar edilen hedeflerle ivme yakaladığında profilin daha net şekillenecek.';
      } else if (balanceScore >= 78 && avg >= 60) {
        name = 'Dengeli Gelişimci';
        subtitle = 'Çok yönlü ve planlı profil';
        description = 'Tüm kategorilerinde yüksek ve birbirine yakın bir düzen koruyorsun. Hem zihinsel hem günlük rutinlerinde istikrarlı bir çizgin var.';
      } else if (pair.includes('zihin') && pair.includes('yazılım')) {
        name = 'Analitik Üretici';
        subtitle = 'Öğrenme ve problem çözme odaklı';
        description = 'Bilgi edinme ve teknik üretim bir arada öne çıkıyor. Karmaşık konuları sistemli biçimde parçalara ayırıp somut çıktı üretmeye yatkınsın.';
      } else if (pair.includes('fizik') && pair.includes('disiplin')) {
        name = 'İstikrarlı Uygulayıcı';
        subtitle = 'Eylem ve süreklilik odaklı';
        description = 'Planları ertelemek yerine uygulamaya geçme eğilimin yüksek. Düzenli hareket ve rutin takibi genel enerjini besliyor.';
      } else if (pair.includes('yarat') && pair.includes('zihin')) {
        name = 'Meraklı Zihin';
        subtitle = 'Araştıran ve fikir üreten profil';
        description = 'Öğrenme merakınla özgün düşünme biçimin birbirini tamamlıyor. Okuduklarını veya gözlemlediklerini yeni fikirlere dönüştürmekte güçlüsün.';
      } else if (pair.includes('yazılım') && pair.includes('yarat')) {
        name = 'Pratik Tasarımcı';
        subtitle = 'Teknik beceri ve yaratıcılık birleşimi';
        description = 'Fikirleri çalışan araçlara veya somut projelere dönüştürmeyi seviyorsun. Üretim sürecinde hem işlevselliğe hem sadeliğe önem veriyorsun.';
      } else if (pair.includes('zihin') || pair.includes('okuma')) {
        name = 'Meraklı Zihin';
        subtitle = 'Öğrenme ve okuma ağırlıklı profil';
        description = 'Zihinsel gelişim ve yeni şeyler keşfetme motivasyonun diğer alanlardan önde. Bu birikimi günlük pratik hedeflerle desteklemek dengeyi artırır.';
      } else if (top.power - weakest.power >= 26) {
        name = `${top.name} Odaklı Profil`;
        subtitle = 'Belirgin uzmanlık eğilimi';
        description = `Gelişimin belirgin biçimde ${top.name} alanında yoğunlaşıyor. Güçlü olduğun tarafı korurken ${weakest.name} tarafına küçük hedefler eklemek overall puanını hızla yükseltir.`;
      }

      const strengths = [
        `Öne çıkan kategori: ${top.name} (${Math.round(top.power)}/100)`,
        second.id !== top.id ? `İkinci güçlü alan: ${second.name} (${Math.round(second.power)}/100)` : `Kategori dengesi: %${balanceScore}`,
        decayingCats.length === 0 ? 'Tüm kategoriler güncel durumda' : `Genel Skor ortalama: ${avg} / 100`,
      ];

      const attention = decayingCats.length > 0
        ? `Pasif kalanlar: ${decayingCats.map((c) => `${c.name} (${getDaysIdle(c)} gün)`).join(', ')}`
        : `En düşük puanlı alan: ${weakest.name} (${Math.round(weakest.power)}/100)`;

      const advice = decayingCats.length > 0
        ? `${decayingCats[0].name} kategorisinde kısa bir hedef tamamlayarak gerilemeyi durdurabilirsin.`
        : `${weakest.name} alanında düzenli ilerlemek overall puanını en hızlı artıracak adımdır.`;

      return { name, subtitle, description, strengths, attention, advice, balanceScore, decayingCats, top, weakest };
    }

    function advanceDays(days) {
      ensureSimBackup();

      // Snapshot user's currently entered inputs on screen before advancing
      document.querySelectorAll('[data-sim-goal-input]').forEach((inp) => {
        const id = inp.dataset.simGoalInput;
        const val = Number(inp.value);
        if (val > 0) {
          simGoalInputs[id] = val;
        } else {
          delete simGoalInputs[id];
        }
      });

      const activeSimGoals = state.goals.filter((g) => simSelectedGoals[g.id] || (simGoalInputs[g.id] && simGoalInputs[g.id] > 0));
      let totalGainedCats = new Set();

      // Simulate day by day so checked goals grow & unchecked categories decay realistically
      for (let d = 1; d <= days; d += 1) {
        state.simDay += 1;

        activeSimGoals.forEach((g) => {
          const cat = getCategory(g.categoryId);
          if (!cat) return;
          const perDayAmount = (simGoalInputs[g.id] && simGoalInputs[g.id] > 0) ? Number(simGoalInputs[g.id]) : g.target;
          const runsToday = g.frequency === 'daily' || (d % 7 === 0 || (days < 7 && d === days));
          if (!runsToday) return;

          g.totalLogged = Math.round(((g.totalLogged || 0) + perDayAmount) * 10) / 10;
          g.progress = Math.round(perDayAmount * 10) / 10;
          const gain = getGoalPowerGain(g, perDayAmount);
          cat.power = Math.min(100, Math.round((cat.power + gain) * 100) / 100);
          if (cat.power > (cat.peakPower || 0)) cat.peakPower = cat.power;
          cat.lastCompletedDay = state.simDay;
          cat.streak = (cat.streak || 0) + 1;
          totalGainedCats.add(cat.name);
        });

        // Tüm hedefler seçiliyse global seri +1, 1 hedef bile eksikse seri sıfırlanır
        const allSelected = state.goals.length > 0 && state.goals.every((g) => simSelectedGoals[g.id] || (simGoalInputs[g.id] && simGoalInputs[g.id] > 0));
        if (allSelected) {
          state.globalStreak = (state.globalStreak || 0) + 1;
          state.lastAllCompletedDay = state.simDay;
        } else {
          state.globalStreak = 0;
        }

        // Decay categories that were NOT active + 14-day plateau decay for maxed-out categories
        state.categories.forEach((cat) => {
          const idle = getDaysIdle(cat);
          if (idle >= 2) {
            cat.power = Math.max(5, Math.round((cat.power - 1.2) * 100) / 100);
            cat.streak = 0;
            cat.maxDaysSameTarget = 0;
            return;
          }
          // Check plateau: power >= 95 for 14+ days without increasing any goal's target in this category
          if (cat.power >= 95) {
            const catGoals = state.goals.filter((g) => g.categoryId === cat.id);
            const lastRaise = Math.max(
              cat.lastTargetIncreaseDay || 0,
              ...catGoals.map((g) => g.targetChangedOnDay || 0)
            );
            const daysSinceRaise = state.simDay - lastRaise;
            cat.maxDaysSameTarget = daysSinceRaise;
            if (daysSinceRaise >= 14) {
              cat.power = Math.max(5, Math.round((cat.power - 0.8) * 100) / 100);
              cat.plateauDecaying = true;
            } else {
              cat.plateauDecaying = false;
            }
          } else {
            cat.plateauDecaying = false;
          }
        });
      }

      if (activeSimGoals.length > 0) {
        addLog(`+${days} gün simüle edildi: ${activeSimGoals.length} seçili hedef uygulandı, diğerleri pasif kaldı.`, 'info');
        showToast(`+${days} gün simüle edildi (${activeSimGoals.length} hedef uygulandı).`);
      } else {
        addLog(`+${days} gün simüle edildi: hiçbir hedef seçilmediği için tüm kategoriler geriledi.`, 'decay');
        showToast(`+${days} gün simüle edildi (hiç hedef seçilmedi).`);
      }
      render();
    }

    function logGoalProgress(goalId, amount, targetDate = null) {
      const todayKey = getTodayIso();
      const dKey = targetDate || todayKey;
      if (dKey > todayKey) {
        showToast('Gelecek tarihe veri girilemez.');
        return;
      }
      const isToday = dKey === todayKey;
      const goal = state.goals.find((g) => g.id === goalId);
      if (!goal) return;
      const numericAmount = Number(amount);
      if (!numericAmount || numericAmount === 0) return;

      const cat = getCategory(goal.categoryId);
      if (!cat) return;

      const wasCompleted = isGoalCompletedOnDate(goal, dKey);
      const prevProgress = isToday ? (goal.progress || 0) : getGoalProgressOnDate(goal, dKey);
      const prevTotal = goal.totalLogged || 0;

      if (numericAmount < 0) {
        if (prevProgress <= 0) return;
        const sub = Math.abs(numericAmount);
        const newProgress = Math.max(0, Math.round((prevProgress - sub) * 10) / 10);
        const actualSub = Math.round((prevProgress - newProgress) * 10) / 10;
        if (actualSub <= 0) return;
        goal.totalLogged = Math.max(0, Math.round((prevTotal - actualSub) * 10) / 10);
        if (isToday) goal.progress = newProgress;
        recordDayGoalAmount(goal.id, -actualSub, dKey);

        const prevPartialXp = getProportionalGoalXp(goal, prevProgress);
        const newPartialXp = getProportionalGoalXp(goal, newProgress);
        const xpDrop = Math.max(0, prevPartialXp - newPartialXp);
        let powerDrop = 0;

        if (wasCompleted) {
          if (newProgress < goal.target) {
            const gain = typeof goal.lastPowerGainApplied === 'number' && isToday ? goal.lastPowerGainApplied : getGoalPowerGain(goal, prevProgress);
            powerDrop = gain;
            if (isToday) {
              goal.completedOnDay = null;
              goal.lastPowerGainApplied = 0;
            }
            setGoalCompletedFlag(goal.id, dKey, false);
            cat.power = Math.max(5, Math.round((cat.power - gain) * 100) / 100);
            cat.streak = Math.max(0, (cat.streak || 0) - 1);
            cat.completedCount = Math.max(0, (cat.completedCount || 0) - 1);
            state.totalXp = Math.max(0, (state.totalXp || 0) - xpDrop);
            if (state.dayHistory && state.dayHistory[dKey]) {
              const nextCnt = Math.max(0, (state.dayHistory[dKey] || 1) - 1);
              if (nextCnt > 0) state.dayHistory[dKey] = nextCnt;
              else delete state.dayHistory[dKey];
            }
            updateGlobalStreakOnChange();
          } else if (actualSub > 0) {
            const oldGain = getGoalPowerGain(goal, prevProgress);
            const newGain = getGoalPowerGain(goal, newProgress);
            const diff = Math.max(0, Math.round((oldGain - newGain) * 100) / 100);
            powerDrop = diff;
            if (isToday) goal.lastPowerGainApplied = newGain;
            cat.power = Math.max(5, Math.round((cat.power - diff) * 100) / 100);
            state.totalXp = Math.max(0, (state.totalXp || 0) - xpDrop);
          }
        } else if (xpDrop > 0) {
          state.totalXp = Math.max(0, (state.totalXp || 0) - xpDrop);
        }
        addLog(`"${goal.title}" (${formatDateTr(dKey)}): -${formatNumber(actualSub)} ${goal.unit} azaltıldı (${formatNumber(newProgress)}/${formatNumber(goal.target)}, Toplam: ${formatNumber(goal.totalLogged)}).`, 'info');
        if (powerDrop > 0 && xpDrop > 0) {
          showToast(`${cat.name} -${formatNumber(powerDrop)} puan (-${xpDrop} TP)`);
        } else if (powerDrop > 0) {
          showToast(`${cat.name} -${formatNumber(powerDrop)} puan azaldı.`);
        } else if (xpDrop > 0) {
          showToast(`-${xpDrop} TP azaldı.`);
        }
        saveState();
        render();
        return;
      }

      const newProgress = Math.round((prevProgress + numericAmount) * 10) / 10;
      goal.totalLogged = Math.round((prevTotal + numericAmount) * 10) / 10;
      if (isToday) goal.progress = newProgress;
      recordDayGoalAmount(goal.id, numericAmount, dKey);

      const partialXpDelta = Math.max(0, getProportionalGoalXp(goal, newProgress) - getProportionalGoalXp(goal, prevProgress));

      if (!wasCompleted && newProgress >= goal.target) {
        if (isToday) {
          goal.lastProgressBeforeComplete = prevProgress;
          goal.lastAddedOnComplete = numericAmount;
        }
        // Önceki kısmi TP zaten eklendiği için tamamlanırken yalnızca kalan farkı ekle
        finalizeGoalCompletion(goal, cat, false, dKey, prevProgress);
      } else if (wasCompleted) {
        const oldGain = typeof goal.lastPowerGainApplied === 'number' ? goal.lastPowerGainApplied : getGoalPowerGain(goal, prevProgress);
        const newGain = getGoalPowerGain(goal, newProgress);
        const extraGain = Math.max(0, Math.round((newGain - oldGain) * 100) / 100);
        if (isToday) {
          goal.lastPowerGainApplied = newGain;
          goal.lastAddedOnComplete = Math.round(((goal.lastAddedOnComplete || 0) + numericAmount) * 10) / 10;
        }
        if (extraGain > 0) {
          cat.power = Math.min(100, Math.round((cat.power + extraGain) * 100) / 100);
          if (cat.power > (cat.peakPower || 0)) cat.peakPower = cat.power;
        }
        if (partialXpDelta > 0) state.totalXp = (state.totalXp || 0) + partialXpDelta;
        addLog(`"${goal.title}" (${formatDateTr(dKey)}): fazladan +${formatNumber(numericAmount)} ${goal.unit} (${formatNumber(newProgress)}/${formatNumber(goal.target)}) → +${partialXpDelta} TP.`, 'gain');
        if (partialXpDelta > 0) showToast(`+${partialXpDelta} TP arttı.`);
        saveState();
        render();
      } else {
        if (partialXpDelta > 0) state.totalXp = (state.totalXp || 0) + partialXpDelta;
        addLog(`"${goal.title}" (${formatDateTr(dKey)}): +${formatNumber(numericAmount)} ${goal.unit} eklendi (${formatNumber(newProgress)}/${formatNumber(goal.target)}) → +${partialXpDelta} TP.`, 'info');
        if (partialXpDelta > 0) showToast(`+${partialXpDelta} TP arttı.`);
        saveState();
        render();
      }
    }

    function getCategoryGoalCountFactor(catId) {
      if (!catId) return 1;
      const n = Math.max(1, state.goals.filter((g) => g.categoryId === catId).length);
      if (n === 1) return 1;
      // 1 hedef -> 1.0x | 2 -> 1.6x toplam (0.8x/hedef) | 3 -> 2.2x | 4 -> 2.8x (her zaman 1 hedefliden yüksek, doğrusaldan az)
      const totalFactor = 1 + (n - 1) * 0.6;
      return totalFactor / n;
    }

    function getProportionalGoalXp(goal, progressVal) {
      if (!goal || !goal.target || goal.target <= 0) return 0;
      const fullGain = getGoalPowerGain(goal, goal.target);
      const fullXp = Math.round(fullGain * 20);
      const p = Math.max(0, Number(progressVal || 0));
      if (p <= 0) return 0;
      const ratio = Math.min(1, p / goal.target);
      let xp = Math.round(fullXp * ratio);
      if (p > goal.target) {
        const extraGain = Math.max(0, getGoalPowerGain(goal, p) - fullGain);
        xp += Math.round(extraGain * 15);
      }
      return xp;
    }

    function getGoalPowerGain(goal, amountDone = null) {
      // 10 başlangıç puanına göre dengelenmiş taban TP hızı
      const base = goal && goal.frequency === 'weekly' ? 4.5 : 1.8;
      const catFactor = goal ? getCategoryGoalCountFactor(goal.categoryId) : 1;
      if (amountDone === null || !goal) return Math.round(base * catFactor * 100) / 100;
      const ratio = Number(amountDone) / Math.max(1, Number(goal.target) || 1);
      const rawMult = ratio <= 1 ? Math.max(0.2, ratio) : 1 + (ratio - 1) * 0.5;
      const mult = Math.min(3.5, rawMult);
      return Math.round(base * mult * catFactor * 100) / 100;
    }

    function isDayCompleteForStreak(dateKey, targetState = null) {
      const s = targetState || state;
      if (!s || !s.goals || s.goals.length === 0) return false;
      // O gün en az 1 hedef tamamlandıysa (günlük tamamlama, haftalık kapsam veya geçmiş dayHistory) seri günü sayılır
      if (s.dayGoalCompleted && s.dayGoalCompleted[dateKey] && Object.keys(s.dayGoalCompleted[dateKey]).length > 0) {
        return true;
      }
      if (s.dayHistory && Number(s.dayHistory[dateKey] || 0) > 0) {
        return true;
      }
      // Haftalık bir hedef o hafta içinde tamamlandıysa haftanın geçmiş/bugünkü günlerini kapsar
      const weekDays = getWeekDaysIso(dateKey);
      const hasWeeklyDone = s.goals.some((g) =>
        g.frequency === 'weekly' &&
        weekDays.some((dk) => Boolean(s.dayGoalCompleted && s.dayGoalCompleted[dk] && s.dayGoalCompleted[dk][g.id]))
      );
      return hasWeeklyDone;
    }

    function computeStreakForState(targetState = null) {
      const s = targetState || state;
      if (!s || !s.goals || s.goals.length === 0) return 0;
      const today = parseIsoDate(formatIsoDate(new Date()));
      const todayKey = formatIsoDate(today);
      const cursor = new Date(today);

      // Bugün henüz tamamlanmadıysa dünden geriye say (aktif seri gün içinde sıfırlanmasın)
      if (!isDayCompleteForStreak(todayKey, s)) {
        cursor.setDate(cursor.getDate() - 1);
      }

      let streak = 0;
      for (let i = 0; i < 400; i += 1) {
        const key = formatIsoDate(cursor);
        if (isDayCompleteForStreak(key, s)) {
          streak += 1;
          cursor.setDate(cursor.getDate() - 1);
        } else {
          break;
        }
      }
      return streak;
    }

    function updateGlobalStreakOnChange() {
      state.globalStreak = computeStreakForState(state);
    }

    function completeGoal(goalId, silent = false, targetDate = null) {
      const todayKey = getTodayIso();
      const dKey = targetDate || todayKey;
      if (dKey > todayKey) {
        showToast('Gelecek tarihe veri girilemez.');
        return false;
      }
      const isToday = dKey === todayKey;
      const goal = state.goals.find((g) => g.id === goalId);
      if (!goal || isGoalCompletedOnDate(goal, dKey)) return false;
      const cat = getCategory(goal.categoryId);
      if (!cat) return false;

      const prevProgress = isToday ? (goal.progress || 0) : getGoalProgressOnDate(goal, dKey);
      const remaining = Math.max(0, Math.round((goal.target - prevProgress) * 10) / 10);
      if (isToday) {
        goal.lastProgressBeforeComplete = prevProgress;
        goal.lastAddedOnComplete = remaining;
        goal.progress = goal.target;
      }
      goal.totalLogged = Math.round(((goal.totalLogged || 0) + remaining) * 10) / 10;
      recordDayGoalAmount(goal.id, remaining, dKey);

      finalizeGoalCompletion(goal, cat, silent, dKey);
      return true;
    }

    function finalizeGoalCompletion(goal, cat, silent = false, targetDate = null, prevProgOverride = null) {
      const todayKey = getTodayIso();
      const dKey = targetDate || todayKey;
      const isToday = dKey === todayKey;
      if (isToday) {
        goal.completedOnDay = state.simDay;
        cat.lastCompletedDay = state.simDay;
      }
      setGoalCompletedFlag(goal.id, dKey, true);
      const finalProg = isToday ? (goal.progress || goal.target) : goal.target;
      const gain = getGoalPowerGain(goal, finalProg);
      if (isToday) goal.lastPowerGainApplied = gain;
      cat.power = Math.min(100, Math.round((cat.power + gain) * 100) / 100);
      if (cat.power > (cat.peakPower || 0)) cat.peakPower = cat.power;
      cat.streak = (cat.streak || 0) + 1;
      cat.completedCount = (cat.completedCount || 0) + 1;

      const prevP = typeof prevProgOverride === 'number' ? prevProgOverride : (typeof goal.lastProgressBeforeComplete === 'number' ? goal.lastProgressBeforeComplete : 0);
      const xpEarned = Math.max(0, getProportionalGoalXp(goal, finalProg) - getProportionalGoalXp(goal, prevP));
      state.totalXp = (state.totalXp || 0) + xpEarned;

      updateGlobalStreakOnChange();
      if (!state.dayHistory) state.dayHistory = {};
      state.dayHistory[dKey] = (state.dayHistory[dKey] || 0) + 1;

      addLog(`"${goal.title}" (${formatDateTr(dKey)}) tamamlandı → ${cat.name} +${formatNumber(gain)} puan (Toplam: ${formatNumber(goal.totalLogged)} ${goal.unit}).`, 'gain');
      if (!silent) {
        showToast(`${cat.name} +${formatNumber(gain)} puan${xpEarned > 0 ? ` (+${xpEarned} TP)` : ''} arttı.`);
        saveState();
        render();
      }
    }

    function undoCompleteGoal(goalId, silent = false, targetDate = null) {
      const todayKey = getTodayIso();
      const dKey = targetDate || todayKey;
      const isToday = dKey === todayKey;
      const goal = state.goals.find((g) => g.id === goalId);
      if (!goal || !isGoalCompletedOnDate(goal, dKey)) return false;
      const cat = getCategory(goal.categoryId);

      // Haftalık hedef başka bir günde tamamlanmışsa o günü de bulup geri al
      let actualDateKey = dKey;
      if (!isToday && goal.frequency === 'weekly' && !(state.dayGoalCompleted && state.dayGoalCompleted[dKey] && state.dayGoalCompleted[dKey][goal.id])) {
        const found = getWeekDaysIso(dKey).find((dk) => Boolean(state.dayGoalCompleted && state.dayGoalCompleted[dk] && state.dayGoalCompleted[dk][goal.id]));
        if (found) actualDateKey = found;
      }

      const added = isToday && typeof goal.lastAddedOnComplete === 'number' ? goal.lastAddedOnComplete : getGoalProgressOnDate(goal, actualDateKey);
      const prevProg = isToday && typeof goal.lastProgressBeforeComplete === 'number' ? goal.lastProgressBeforeComplete : 0;
      const gain = isToday && typeof goal.lastPowerGainApplied === 'number' ? goal.lastPowerGainApplied : getGoalPowerGain(goal);

      goal.totalLogged = Math.max(0, Math.round(((goal.totalLogged || 0) - added) * 10) / 10);
      if (isToday || actualDateKey === todayKey) {
        goal.progress = prevProg;
        goal.completedOnDay = null;
      }
      setGoalCompletedFlag(goal.id, actualDateKey, false);
      recordDayGoalAmount(goal.id, -added, actualDateKey);

      if (cat) {
        cat.power = Math.max(5, Math.round((cat.power - gain) * 100) / 100);
        cat.streak = Math.max(0, (cat.streak || 0) - 1);
        cat.completedCount = Math.max(0, (cat.completedCount || 0) - 1);
      }

      const xpRevert = Math.round(gain * 20);
      state.totalXp = Math.max(0, (state.totalXp || 0) - xpRevert);

      updateGlobalStreakOnChange();
      if (state.dayHistory && state.dayHistory[actualDateKey]) {
        const nextCnt = Math.max(0, (state.dayHistory[actualDateKey] || 1) - 1);
        if (nextCnt > 0) state.dayHistory[actualDateKey] = nextCnt;
        else delete state.dayHistory[actualDateKey];
      }

      addLog(`"${goal.title}" (${formatDateTr(actualDateKey)}) geri alındı → ${cat ? cat.name : 'Kategori'} -${gain} puan.`, 'info');
      if (!silent) {
        showToast(`${cat ? cat.name + ' ' : ''}-${formatNumber(gain)} puan${xpRevert > 0 ? ` (-${xpRevert} TP)` : ''} azaldı.`);
        saveState();
        render();
      }
      return true;
    }

    function completeAllGoals(targetDate = null) {
      const dKey = targetDate || getTodayIso();
      let count = 0;
      state.goals.forEach((g) => {
        if (!isGoalCompletedOnDate(g, dKey)) {
          completeGoal(g.id, true, dKey);
          count += 1;
        }
      });
      if (count > 0) {
        showToast(`${count} hedef tamamlandı.`);
        saveState();
        render();
      }
    }

    function undoAllGoals(targetDate = null) {
      const dKey = targetDate || getTodayIso();
      let count = 0;
      state.goals.forEach((g) => {
        if (isGoalCompletedOnDate(g, dKey)) {
          undoCompleteGoal(g.id, true, dKey);
          count += 1;
        }
      });
      if (count > 0) {
        showToast(`${count} hedef geri alındı.`);
        saveState();
        render();
      }
    }

    function cleanupEmptyCategory(catId) {
      if (!catId) return;
      const hasGoals = state.goals.some((x) => x.categoryId === catId);
      if (!hasGoals) {
        const cat = getCategory(catId);
        if (cat) {
          state.categories = state.categories.filter((c) => c.id !== catId);
          addLog(`Bağlı hedef kalmadığı için kategori otomatik silindi: ${cat.name}.`, 'info');
          showToast(`${cat.name} kategorisi boş kaldığı için silindi.`);
        }
      }
    }

    let pendingDeleteAction = null;

    function openDeleteConfirm(title, message, onConfirm) {
      pendingDeleteAction = onConfirm;
      const modal = document.getElementById('delete-confirm-modal');
      const tEl = document.getElementById('del-confirm-title');
      const mEl = document.getElementById('del-confirm-msg');
      if (tEl) tEl.textContent = title;
      if (mEl) mEl.textContent = message;
      if (modal) {
        modal.classList.remove('hidden');
        modal.classList.add('flex');
      }
      if (window.lucide) lucide.createIcons();
    }

    function closeDeleteConfirm() {
      pendingDeleteAction = null;
      const modal = document.getElementById('delete-confirm-modal');
      if (modal) {
        modal.classList.add('hidden');
        modal.classList.remove('flex');
      }
    }

    function purgeGoalProgressHistory(goal) {
      if (!goal) return;
      if (state.dayGoalCompleted) {
        Object.keys(state.dayGoalCompleted).forEach((dateKey) => {
          if (state.dayGoalCompleted[dateKey] && state.dayGoalCompleted[dateKey][goal.id]) {
            delete state.dayGoalCompleted[dateKey][goal.id];
            if (Object.keys(state.dayGoalCompleted[dateKey]).length === 0) delete state.dayGoalCompleted[dateKey];
          }
        });
      }
      // Tüm tarihlerdeki dayGoalHistory kayıtlarından bu hedefi temizle
      if (state.dayGoalHistory && typeof state.dayGoalHistory === 'object') {
        Object.keys(state.dayGoalHistory).forEach((dateKey) => {
          const dayMap = state.dayGoalHistory[dateKey];
          if (dayMap && Object.prototype.hasOwnProperty.call(dayMap, goal.id)) {
            const val = Number(dayMap[goal.id] || 0);
            delete dayMap[goal.id];
            if (Object.keys(dayMap).length === 0) {
              delete state.dayGoalHistory[dateKey];
            }
            // Eğer bu hedef o gün hedefini doldurduysa çetele sayısından da düş
            if (val >= (goal.target || 1) && state.dayHistory && state.dayHistory[dateKey]) {
              const nextCnt = Math.max(0, state.dayHistory[dateKey] - 1);
              if (nextCnt > 0) state.dayHistory[dateKey] = nextCnt;
              else delete state.dayHistory[dateKey];
            }
          }
        });
      }
      // 2) Bugün tamamlandı olarak işaretliyse bugünün çetele sayısını kesin olarak düşür
      if (goal.completedOnDay === state.simDay && state.dayHistory) {
        const todayKey = getTodayIso();
        const nextCnt = Math.max(0, (state.dayHistory[todayKey] || 1) - 1);
        if (nextCnt > 0) state.dayHistory[todayKey] = nextCnt;
        else delete state.dayHistory[todayKey];
      }
      // 3) Hiç hedef kalmadıysa çetele, grafik geçmişi, seri ve XP'yi tertemiz sıfırla
      if (state.goals.length === 0) {
        state.dayHistory = {};
        state.dayGoalHistory = {};
        state.globalStreak = 0;
        state.totalXp = 0;
        state.lastAllCompletedDay = null;
      } else {
        updateGlobalStreakOnChange();
      }
    }

    function deleteGoal(goalId) {
      const g = state.goals.find((x) => x.id === goalId);
      if (!g) return;
      openDeleteConfirm(
        'Hedefi Sil',
        `"${g.title}" hedefi silinirse bu hedefe ait tüm ilerleme kalıcı olarak kaybolacaktır. Bu kategoride başka hedef kalmazsa kategori de otomatik kaldırılır. Emin misin?`,
        () => {
          state.goals = state.goals.filter((x) => x.id !== goalId);
          purgeGoalProgressHistory(g);
          addLog(`Hedef ve ilerleme geçmişi silindi: "${g.title}".`, 'info');
          cleanupEmptyCategory(g.categoryId);
          saveState();
          render();
        }
      );
    }

    function deleteCategory(catId) {
      const cat = getCategory(catId);
      if (!cat) return;
      const catGoals = state.goals.filter((g) => g.categoryId === catId);
      openDeleteConfirm(
        'Kategoriyi Sil',
        `"${cat.name}" kategorisi ve içindeki ${catGoals.length} hedef (tüm ilerleme geçmişleriyle birlikte) kalıcı olarak silinecek. Emin misin?`,
        () => {
          state.categories = state.categories.filter((c) => c.id !== catId);
          state.goals = state.goals.filter((g) => g.categoryId !== catId);
          catGoals.forEach((g) => purgeGoalProgressHistory(g));
          addLog(`Kategori ve bağlı ilerleme kayıtları kaldırıldı: ${cat.name}.`, 'info');
          saveState();
          render();
        }
      );
    }

    function renderRadarInto(canvasId, prevInstance) {
      const canvas = document.getElementById(canvasId);
      if (!canvas) return null;
      if (prevInstance) prevInstance.destroy();

      const isLight = document.documentElement.classList.contains('light');
      const gridColor = isLight ? '#cbd5e1' : '#1a2940';
      const labelColor = isLight ? '#334155' : '#cbd5e1';
      const tickColor = isLight ? '#64748b' : '#64748b';
      const legendColor = isLight ? '#475569' : '#94a3b8';
      const activeCats = getActiveCategories();
      const isEmpty = activeCats.length === 0;

      const labels = isEmpty
        ? ['—', '—', '—', '—', '—', '—']
        : activeCats.map((c) => c.name);
      const currentData = isEmpty
        ? [0, 0, 0, 0, 0, 0]
        : activeCats.map((c) => c.power);
      const peakData = isEmpty
        ? [0, 0, 0, 0, 0, 0]
        : activeCats.map((c) => Math.max(c.peakPower || c.power, c.power));
      const pointColors = isEmpty
        ? []
        : activeCats.map((c) => (getDaysIdle(c) >= 3 ? '#64748b' : (isLight ? '#2563eb' : '#60a5fa')));

      const datasets = isEmpty
        ? [
            {
              label: 'Boş Ağ (Kategori Eklenmedi)',
              data: currentData,
              fill: false,
              borderColor: 'transparent',
              pointRadius: 0,
            },
          ]
        : [
            {
              label: 'Güncel Durum',
              data: currentData,
              fill: true,
              backgroundColor: isLight ? 'rgba(37, 99, 235, 0.16)' : 'rgba(59, 130, 246, 0.22)',
              borderColor: isLight ? '#2563eb' : '#3b82f6',
              borderWidth: 2,
              pointBackgroundColor: pointColors,
              pointBorderColor: isLight ? '#ffffff' : '#0c131f',
              pointBorderWidth: 1.5,
              pointRadius: 4,
              pointHoverRadius: 6,
            },
            {
              label: 'En Yüksek Seviye',
              data: peakData,
              fill: false,
              borderColor: isLight ? '#94a3b8' : '#475569',
              borderWidth: 1.5,
              borderDash: [4, 4],
              pointRadius: 2,
              pointBackgroundColor: isLight ? '#94a3b8' : '#475569',
            },
          ];

      return new Chart(canvas.getContext('2d'), {
        type: 'radar',
        data: { labels, datasets },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          animation: { duration: 280 },
          scales: {
            r: {
              min: 0,
              max: 100,
              ticks: {
                stepSize: 20,
                color: tickColor,
                backdropColor: 'transparent',
                font: { size: 10 },
              },
              grid: { color: gridColor },
              angleLines: { color: gridColor },
              pointLabels: {
                color: labelColor,
                font: { size: 12, weight: '500', family: 'Inter, sans-serif' },
              },
            },
          },
          plugins: {
            legend: {
              position: 'bottom',
              labels: { color: legendColor, boxWidth: 12, font: { size: 11 } },
            },
            tooltip: {
              enabled: !isEmpty,
              backgroundColor: isLight ? '#ffffff' : '#0a101b',
              borderColor: isLight ? '#cbd5e1' : '#253957',
              borderWidth: 1,
              titleColor: isLight ? '#1d4ed8' : '#93c5fd',
              bodyColor: isLight ? '#1e293b' : '#e2e8f0',
              callbacks: {
                afterBody: (items) => {
                  const cat = activeCats[items[0].dataIndex];
                  if (!cat) return '';
                  const idle = getDaysIdle(cat);
                  return idle >= 3 ? `${idle} gündür pasif (gerileme aktif)` : `Son aktivite: ${idle === 0 ? 'Bugün' : idle + ' gün önce'}`;
                },
              },
            },
          },
        },
      });
    }

    function renderRadarChart() {
      radarChartInstance = renderRadarInto('radar-chart', radarChartInstance);
    }

    function renderArchetypeRadarChart() {
      archetypeRadarInstance = renderRadarInto('archetype-radar-chart', archetypeRadarInstance);
    }

    function renderSimRadarChart() {
      simRadarInstance = renderRadarInto('sim-radar-chart', simRadarInstance);
    }

    function ensureSimBackup() {
      if (!simBackup) {
        simBackup = JSON.parse(JSON.stringify(state));
      }
    }

    function resetSimulation() {
      if (!simBackup && Object.keys(simSelectedGoals).length === 0 && Object.keys(simGoalInputs).length === 0) {
        showToast('Sıfırlanacak bir simülasyon yok.');
        return;
      }
      if (simBackup) {
        state = JSON.parse(JSON.stringify(simBackup));
      }
      simBackup = null;
      simGoalInputs = {};
      simSelectedGoals = {};
      saveState();
      showToast('Simülasyon sıfırlandı; gerçek veriler geri yüklendi.');
      render();
    }

    function recordDayGoalAmount(goalId, delta, dateKey = null) {
      if (!delta) return;
      if (!state.dayGoalHistory) state.dayGoalHistory = {};
      const key = dateKey || getTodayIso();
      if (!state.dayGoalHistory[key]) state.dayGoalHistory[key] = {};
      const next = Math.max(0, Math.round(((state.dayGoalHistory[key][goalId] || 0) + delta) * 10) / 10);
      if (next > 0) state.dayGoalHistory[key][goalId] = next;
      else {
        delete state.dayGoalHistory[key][goalId];
        if (Object.keys(state.dayGoalHistory[key]).length === 0) delete state.dayGoalHistory[key];
      }
    }

    function getWeeklyGoalAmount(goal) {
      const now = new Date();
      let sum = 0;
      let hasHistory = false;
      if (state.dayGoalHistory) {
        for (let i = 0; i < 7; i += 1) {
          const d = new Date(now);
          d.setDate(now.getDate() - i);
          const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
          const val = state.dayGoalHistory[key] && Number(state.dayGoalHistory[key][goal.id] || 0);
          if (val > 0) {
            sum += val;
            hasHistory = true;
          }
        }
      }
      if (!hasHistory && (goal.progress || 0) > 0) {
        sum = Number(goal.progress || 0);
      }
      return Math.round(sum * 10) / 10;
    }

    function formatInsightSentence(goal, amount, prefix) {
      const titleSafe = escapeHtml(goal.title || 'Hedef');
      const amtStr = formatNumber(amount);
      const unitStr = escapeHtml(goal.unit || 'adet');
      return `${prefix} <strong>${titleSafe}</strong> · ${amtStr} ${unitStr}`;
    }

    function computePlayerClass(level, rank, streak) {
      const activeCats = getActiveCategories();
      const sortedByPower = [...activeCats].sort((a, b) => b.power - a.power);
      const sortedByFreq = [...activeCats].sort((a, b) => (b.completedCount || 0) - (a.completedCount || 0));
      const top = sortedByPower[0];
      const second = sortedByPower[1];
      const freqTop = sortedByFreq[0];
      const t1 = top ? top.name.toLocaleLowerCase('tr-TR') : '';
      const t2 = second ? second.name.toLocaleLowerCase('tr-TR') : '';
      const pair = `${t1} ${t2}`;
      const catCount = activeCats.length;
      const totalCompletions = activeCats.reduce((s, c) => s + (c.completedCount || 0), 0);

      let baseNoun = 'Yolcu';
      if (catCount === 0) {
        baseNoun = 'Yolcu';
      } else if (catCount >= 6) {
        baseNoun = level >= 80 ? 'Evren Mimarı' : level >= 50 ? 'Polimat' : 'Çok Yönlü Kâşif';
      } else if (catCount >= 4 && sortedByPower[0] && sortedByPower[sortedByPower.length - 1] && (sortedByPower[0].power - sortedByPower[sortedByPower.length - 1].power) <= 12) {
        baseNoun = level >= 70 ? 'Ulu Dengeci' : level >= 40 ? 'Denge Muhafızı' : 'Uyum Arayıcısı';
      } else if (pair.includes('yazılım') && pair.includes('zihin')) {
        baseNoun = level >= 75 ? 'Algoritma Mimarı' : level >= 45 ? 'Kod Alimi' : 'Mantık Çırağı';
      } else if (pair.includes('teknoloji') && pair.includes('yaratıcılık')) {
        baseNoun = level >= 75 ? 'İnovasyon Mimarı' : level >= 45 ? 'Dijital Tasarımcı' : 'Fikir Üreticisi';
      } else if (pair.includes('fiziksel') && pair.includes('disiplin')) {
        baseNoun = level >= 75 ? 'Demir İrade' : level >= 45 ? 'İrade Atleti' : 'Azimli Koşucu';
      } else if (pair.includes('dil') && pair.includes('edebiyat')) {
        baseNoun = level >= 75 ? 'Söz Ustası' : level >= 45 ? 'Kelime Gezgini' : 'Okur';
      } else if (pair.includes('finans') && pair.includes('kariyer')) {
        baseNoun = level >= 75 ? 'Vizyoner Lider' : level >= 45 ? 'Stratejist' : 'Planlayıcı';
      } else if (pair.includes('müzik') && pair.includes('yaratıcılık')) {
        baseNoun = level >= 75 ? 'Ritim Üstadı' : level >= 45 ? 'Ezgi Mimarı' : 'Sanatçı Adayı';
      } else if (pair.includes('akademik') && pair.includes('zihin')) {
        baseNoun = level >= 75 ? 'Kuram Ustası' : level >= 45 ? 'Bilgi Avcısı' : 'Araştırmacı';
      } else if (t1.includes('teknoloji') || t1.includes('yazılım')) {
        baseNoun = level >= 75 ? 'Sistem Mimarı' : level >= 45 ? 'Mühendis' : 'Geliştirici';
      } else if (t1.includes('zihin') || t1.includes('edebiyat') || t1.includes('akademik')) {
        baseNoun = level >= 75 ? 'Bilge' : level >= 45 ? 'Stratejist' : 'Okur';
      } else if (t1.includes('fiziksel') || t1.includes('sağlık') || t1.includes('beslenme')) {
        baseNoun = level >= 75 ? 'Şampiyon' : level >= 45 ? 'Atlet' : 'Hareketçi';
      } else if (t1.includes('yaratıcılık') || t1.includes('müzik') || t1.includes('hobi')) {
        baseNoun = level >= 75 ? 'Üstat' : level >= 45 ? 'Tasarımcı' : 'Üretici';
      } else if (t1.includes('disiplin') || t1.includes('uyku')) {
        baseNoun = level >= 75 ? 'İrade Muhafızı' : level >= 45 ? 'Gözcü' : 'Nöbetçi';
      } else if (t1.includes('finans') || t1.includes('kariyer')) {
        baseNoun = level >= 75 ? 'Öncü' : level >= 45 ? 'Yönetici' : 'Girişimci';
      } else if (t1.includes('dil') || t1.includes('iletişim') || t1.includes('sosyal')) {
        baseNoun = level >= 75 ? 'Büyükelçi' : level >= 45 ? 'Hatip' : 'İletişimci';
      } else if (t1.includes('doğa') || t1.includes('seyahat')) {
        baseNoun = level >= 75 ? 'Ulu Kâşif' : level >= 45 ? 'Gezgin' : 'İz Sürücü';
      } else if (t1.includes('ev')) {
        baseNoun = level >= 75 ? 'Düzen Ustası' : level >= 45 ? 'Mimar' : 'Düzenleyici';
      } else {
        baseNoun = level >= 60 ? 'Usta' : 'Aday';
      }

      const letter = (rank.code || 'F')[0];
      let prefix = 'Acemi';
      if (letter === 'S') prefix = streak >= 21 ? 'Ebedi' : streak >= 14 ? 'Sınır Tanımaz' : level >= 97 ? 'Aşkın' : 'Zirve';
      else if (letter === 'A') prefix = streak >= 14 ? 'Durdurulamaz' : totalCompletions >= 40 ? 'Usta El' : 'Efsanevi';
      else if (letter === 'B') prefix = streak >= 10 ? 'Sarsılmaz' : totalCompletions >= 25 ? 'Adanmış' : 'Seçkin';
      else if (letter === 'C') prefix = streak >= 7 ? 'Kırılmaz' : totalCompletions >= 15 ? 'Azimli' : 'Usta';
      else if (letter === 'D') prefix = streak >= 5 ? 'İstikrarlı' : 'Disiplinli';
      else if (letter === 'E') prefix = totalCompletions >= 5 ? 'Kararlı' : 'İstekli';
      else prefix = level === 0 ? 'Yeni Başlayan' : 'Acemi';

      const freqLabel = freqTop && (freqTop.completedCount || 0) > 0 ? ` · En sık: ${freqTop.name}` : '';
      return {
        title: `${prefix} ${baseNoun}`,
        meta: `${catCount} kategori · ${streak}g seri${freqLabel}`,
        tier: letter,
      };
    }

    function getGoalAmountInDays(goal, numDays) {
      const now = new Date();
      let sum = 0;
      let hasHistory = false;
      if (state.dayGoalHistory) {
        for (let i = 0; i < numDays; i += 1) {
          const d = new Date(now);
          d.setDate(now.getDate() - i);
          const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
          const val = state.dayGoalHistory[key] && Number(state.dayGoalHistory[key][goal.id] || 0);
          if (val > 0) {
            sum += val;
            hasHistory = true;
          }
        }
      }
      if (!hasHistory && (goal.progress || 0) > 0) {
        sum = Number(goal.progress || 0);
      }
      return Math.round(sum * 10) / 10;
    }

    function renderDashboardInsights() {
      const weeklyTop = state.goals
        .map((g) => ({ goal: g, amt: getGoalAmountInDays(g, 7) }))
        .filter((x) => x.amt > 0)
        .sort((a, b) => b.amt - a.amt)[0];

      const monthlyCandidates = state.goals
        .map((g) => ({ goal: g, amt: getGoalAmountInDays(g, 30) }))
        .filter((x) => x.amt > 0)
        .sort((a, b) => b.amt - a.amt);
      // Hafta ve Ay bilgilendirmesinde mümkün olduğunca aynı hedefi gösterme
      const monthlyTop = (weeklyTop
        ? monthlyCandidates.find((x) => x.goal.id !== weeklyTop.goal.id)
        : monthlyCandidates[0]) || null;

      if (state.goals.length === 0) {
        return `
          <section class="panel-card p-3.5 sm:p-4 mb-4">
            <div class="flex items-center justify-between gap-2 mb-1.5">
              <h2 class="text-sm sm:text-base font-semibold text-slate-100 flex items-center gap-2">
                <i data-lucide="info" class="w-4 h-4 text-blue-400"></i>
                Bilgilendirme
              </h2>
              <span class="text-[11px] text-slate-500">Haftalık & Aylık</span>
            </div>
            <p class="text-xs text-slate-400">Hedef ekleyip ilerleme kaydettiğinde en öne çıkan haftalık ve aylık özetin burada görünecek.</p>
          </section>
        `;
      }

      const renderOne = (item, label, prefix, borderCls) => {
        if (!item) {
          return `
            <div class="insight-card-box rounded-lg bg-[#080d16] border border-[#18253a] p-3.5">
              <p class="text-[11px] font-semibold uppercase tracking-wide text-blue-300 mb-1.5">${label}</p>
              <p class="text-xs text-slate-400">Bu dönem için henüz kayıtlı ilerleme yok.</p>
            </div>
          `;
        }
        const cat = getCategory(item.goal.categoryId);
        const catLabel = cat ? escapeHtml(cat.name) : 'Genel';
        const sub = item.goal.subtitle ? ` · ${escapeHtml(item.goal.subtitle)}` : '';
        return `
          <div class="insight-card-box rounded-lg bg-[#080d16] border border-[#18253a] p-3.5">
            <p class="text-[11px] font-semibold uppercase tracking-wide text-blue-300 mb-1.5">${label}</p>
            <div class="border-l-2 ${borderCls} pl-2.5">
              <p class="text-xs sm:text-sm font-medium text-slate-100">${formatInsightSentence(item.goal, item.amt, prefix)}</p>
              <p class="text-[11px] text-slate-400">(${catLabel}) ${escapeHtml(item.goal.title)}${sub}</p>
            </div>
          </div>
        `;
      };

      return `
        <section class="panel-card p-3.5 sm:p-4 mb-4">
          <div class="flex items-center justify-between gap-2 mb-3 flex-wrap">
            <h2 class="text-sm sm:text-base font-semibold text-slate-100 flex items-center gap-2">
              <i data-lucide="info" class="w-4 h-4 text-blue-400"></i>
              Bilgilendirme
            </h2>
            <span class="text-[11px] text-slate-400">Öne çıkan 1 haftalık & 1 aylık özet</span>
          </div>
          <div class="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            ${renderOne(weeklyTop, 'Son 1 Hafta', 'Son 1 haftada', 'border-blue-500/70')}
            ${renderOne(monthlyTop, 'Son 1 Ay', 'Son 1 ayda', 'border-blue-400/60')}
          </div>
        </section>
      `;
    }

    function renderDashboard() {
      const overall = getOverallPower();
      const level = getPlayerLevel();
      const rank = getRank(level);
      const xp = getXpProgress();
      const archetype = computeArchetype();
      const decayingCount = archetype.decayingCats.length;
      const todayKey = getTodayIso();
      const doneToday = state.goals.filter((g) => isGoalCompletedOnDate(g, todayKey)).length;
      const totalGoals = state.goals.length;
      const donePct = totalGoals > 0 ? Math.round((doneToday / totalGoals) * 100) : 0;
      const ringCirc = 2 * Math.PI * 18;
      const ringOffset = ringCirc * (1 - donePct / 100);
      const playerClass = computePlayerClass(level, rank, state.globalStreak || 0);
      const streak = state.globalStreak || 0;
      const quickGoals = state.goals.filter((g) => g.frequency === 'daily' || !isGoalCompletedOnDate(g, todayKey));

      return `
        <!-- Signature Hero KPI Grid: 2x2 Mobile-First, 12-Col Desktop -->
        <section class="grid grid-cols-2 lg:grid-cols-12 gap-3 sm:gap-4 mb-5">
          <!-- 1. Genel Skor (Vibrant Signature Blue Card with Wave SVG) -->
          <div class="hero-kpi-blue p-4 sm:p-5 col-span-2 lg:col-span-4 flex flex-col justify-between min-h-[120px] sm:min-h-[132px]">
            <svg class="hero-wave-svg" viewBox="0 0 300 70" preserveAspectRatio="none" aria-hidden="true">
              <path d="M0,45 C55,15 110,65 170,35 C225,10 265,48 300,28 L300,70 L0,70 Z" fill="#ffffff"></path>
            </svg>
            <div class="relative z-10 flex items-center justify-between gap-2">
              <span class="text-[11px] sm:text-xs font-semibold text-blue-100/90">Genel Skor</span>
              <span class="w-7 h-7 rounded-full bg-white/15 flex items-center justify-center">
                <i data-lucide="activity" class="w-3.5 h-3.5 text-white"></i>
              </span>
            </div>
            <div class="relative z-10 my-1.5">
              <div class="flex items-baseline gap-1.5">
                <span class="text-3xl sm:text-4xl font-extrabold tracking-tight text-white tabular-nums">${overall}</span>
                <span class="text-xs font-medium text-blue-100/75">/ 100</span>
              </div>
            </div>
            <div class="relative z-10">
              <div class="h-1.5 rounded-full bg-white/20 overflow-hidden">
                <div class="h-full bg-white rounded-full transition-all duration-300" style="width:${Math.min(100, overall)}%"></div>
              </div>
              <p class="text-[11px] font-medium text-blue-50/90 mt-1.5 truncate">${
                state.categories.length === 0 ? 'Veri bekleniyor'
                : overall >= 80 ? 'Yüksek istikrar'
                : overall >= 60 ? 'Dengeli yükseliş'
                : overall >= 40 ? 'İstikrarlı ilerleme'
                : 'Odaklanma zamanı'
              }</p>
            </div>
          </div>

          <!-- 2. Seviye & Kademe (Split Signature Card) -->
          <div class="hero-kpi-indigo p-4 sm:p-5 col-span-2 lg:col-span-4 grid grid-cols-2 divide-x divide-[#1c2c44] rank-divider items-center min-h-[120px] sm:min-h-[132px]">
            <div class="pr-3 sm:pr-4 flex flex-col justify-between h-full min-w-0">
              <span class="text-[11px] sm:text-xs font-semibold text-slate-400">Seviye</span>
              <div class="flex items-baseline gap-1.5 my-1">
                <span class="text-3xl sm:text-4xl font-extrabold text-slate-100 leading-none tabular-nums">${level}</span>
                <span class="text-xs text-slate-500">/ 100</span>
              </div>
              <div>
                <div class="h-1.5 rounded-full bg-[#152236] overflow-hidden mb-1">
                  <div class="h-full bg-gradient-to-r from-blue-500 to-sky-400 rounded-full transition-all duration-300" style="width:${xp.pct}%"></div>
                </div>
                <p class="text-[11px] text-slate-400 tabular-nums">${xp.current} / ${xp.needed} TP</p>
              </div>
            </div>
            <div class="pl-3 sm:pl-4 flex flex-col items-center justify-center text-center min-w-0">
              <span class="text-3xl sm:text-4xl font-extrabold text-blue-300 tracking-tight leading-none">${rank.code}</span>
              <span class="text-xs font-semibold text-slate-300 mt-1 leading-tight">${rank.label}</span>
              <span class="class-badge mt-2 inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] sm:text-[11px] font-semibold bg-[#101c30] border border-[#2b4c7e] text-blue-200 max-w-full truncate" title="${escapeHtml(playerClass.title)} (${escapeHtml(playerClass.meta)})">
                ${escapeHtml(playerClass.title)}
              </span>
            </div>
          </div>

          <!-- 3. Bugünkü Hedefler (Circular Progress Ring Card - Ref 1 inspired) -->
          <div class="hero-kpi-sky p-4 sm:p-5 lg:col-span-2 flex flex-col justify-between min-h-[120px] sm:min-h-[132px]">
            <div class="flex items-center justify-between gap-2">
              <span class="text-[11px] sm:text-xs font-semibold text-slate-400">Bugün</span>
              <div class="relative w-10 h-10 shrink-0">
                <svg class="w-10 h-10 -rotate-90" viewBox="0 0 44 44">
                  <circle cx="22" cy="22" r="18" fill="none" stroke="currentColor" stroke-width="4" class="text-slate-700/35"></circle>
                  <circle cx="22" cy="22" r="18" fill="none" stroke="#3b82f6" stroke-width="4" stroke-linecap="round" stroke-dasharray="${ringCirc.toFixed(1)}" stroke-dashoffset="${ringOffset.toFixed(1)}"></circle>
                </svg>
                <span class="absolute inset-0 flex items-center justify-center text-[10px] font-bold text-slate-200 tabular-nums">${donePct}%</span>
              </div>
            </div>
            <div>
              <div class="flex items-baseline gap-1">
                <span class="text-2xl sm:text-3xl font-extrabold text-slate-100 tabular-nums">${doneToday}</span>
                <span class="text-xs font-medium text-slate-500">/ ${totalGoals}</span>
              </div>
              <p class="text-[11px] text-slate-500 mt-1 truncate">${state.categories.length} aktif kategori</p>
            </div>
          </div>

          <!-- 4. Pasif Kategoriler / Seri Durumu -->
          <div class="hero-kpi-status p-4 sm:p-5 lg:col-span-2 flex flex-col justify-between min-h-[120px] sm:min-h-[132px]">
            <div class="flex items-center justify-between gap-2">
              <span class="text-[11px] sm:text-xs font-semibold text-slate-400">Durum</span>
              <span class="w-8 h-8 rounded-full ${decayingCount > 0 ? 'bg-amber-500/15 text-amber-400' : 'bg-blue-500/15 text-blue-400'} flex items-center justify-center">
                <i data-lucide="${decayingCount > 0 ? 'alert-circle' : 'shield-check'}" class="w-4 h-4"></i>
              </span>
            </div>
            <div>
              <div class="flex items-baseline gap-1.5">
                <span class="text-2xl sm:text-3xl font-extrabold ${decayingCount > 0 ? 'text-slate-200' : 'text-blue-300'} tabular-nums">${decayingCount}</span>
                <span class="text-[11px] text-slate-500">pasif</span>
              </div>
              <p class="text-[11px] text-slate-500 mt-1 truncate">
                ${decayingCount > 0 ? archetype.decayingCats.map((c) => c.name).join(', ') : (streak >= 1 ? `${streak} günlük seri aktif` : 'Gerileme yok')}
              </p>
            </div>
          </div>
        </section>

        ${renderDashboardInsights()}

        <!-- Quick Update (directly below Bilgilendirme) -->
        <section class="grid grid-cols-1 mb-5">
          <div class="panel-card p-4 sm:p-6">
            <div class="flex items-center justify-between gap-2 mb-4 flex-wrap">
              <div>
                <h3 class="text-base font-bold text-slate-100 tracking-tight">Hızlı Güncelleme</h3>
                <p class="text-xs text-slate-400 mt-0.5">Bugünkü hedeflerini tek dokunuşla güncelle veya sürükleyerek sırala.</p>
              </div>
              <div class="flex items-center gap-2">
                ${state.goals.length > 0 ? (
                  state.goals.every((g) => isGoalCompletedOnDate(g, todayKey))
                    ? `<button data-undo-all class="btn-secondary px-3 py-1.5 text-xs font-semibold">Tümünü Geri Al</button>`
                    : `<button data-complete-all class="btn-primary px-3.5 py-1.5 text-xs font-semibold">Tümünü Tamamla</button>`
                ) : ''}
                <button data-goto-tab="quests" class="text-xs font-semibold text-blue-400 hover:text-blue-300 px-2 py-1">Tümü →</button>
              </div>
            </div>
            <div class="space-y-2.5 max-h-[460px] overflow-y-auto pr-1" id="dashboard-sortable-list" data-sortable-goals>
              ${quickGoals.map((g) => renderGoalRow(g, true)).join('') || (state.goals.length > 0 ? '<p class="text-xs text-slate-500 py-4 text-center">Bu dönemde yapılacak aktif hedef kalmadı.</p>' : '<p class="text-xs text-slate-500 py-4 text-center">Henüz hedef eklenmedi. Hedefler sekmesinden ilk hedefini ekleyebilirsin.</p>')}
            </div>
          </div>
        </section>


      `;
    }

    function renderGoalRow(g, compact = false, targetDate = null) {
      const todayKey = getTodayIso();
      const dKey = targetDate || todayKey;
      const isToday = dKey === todayKey;
      const cat = getCategory(g.categoryId) || { name: 'Genel' };
      const done = isGoalCompletedOnDate(g, dKey);
      const shownProgress = isToday ? (g.progress || 0) : getGoalProgressOnDate(g, dKey);
      const pct = done && !isToday && shownProgress < g.target ? 100 : Math.min(100, Math.round((shownProgress / g.target) * 100));
      const step = 5;

      return `
        <div data-goal-drag="${g.id}" class="goal-card-item ${done ? 'is-done' : ''} flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div class="min-w-0 flex-1 flex items-start gap-2">
            <span data-goal-drag-handle="${g.id}" class="goal-drag-handle mt-0.5 p-1 -ml-1 rounded cursor-grab active:cursor-grabbing shrink-0 select-none" title="Basılı tutup sürükleyerek sırayı değiştir"><i data-lucide="grip-vertical" class="w-4 h-4"></i></span>
            <div class="min-w-0 flex-1">
              <div class="flex items-center gap-2 flex-wrap mb-0.5">
                <span class="text-sm font-medium ${done ? 'text-blue-200' : 'text-slate-100'} truncate">${escapeHtml(g.title)}</span>
                <span class="text-[10px] px-2 py-0.5 rounded bg-[#111e33] border border-[#223759] text-blue-300">${escapeHtml(cat.name)}</span>
              </div>
              ${g.subtitle ? `<p class="text-xs text-slate-400 mb-1 truncate">${escapeHtml(g.subtitle)}</p>` : ''}
              <div class="flex items-center gap-3 flex-wrap text-xs text-slate-400">
                <span>${g.frequency === 'daily' ? 'Günlük' : 'Haftalık'}: <strong class="text-slate-200 font-medium">${formatNumber(shownProgress)} / ${formatNumber(g.target)}</strong> ${escapeHtml(g.unit)}</span>
                <span class="text-blue-300">Toplam: ${formatNumber(g.totalLogged)} ${escapeHtml(g.unit)}</span>
              </div>
              <div class="mt-2 h-1.5 rounded-full bg-[#152236] overflow-hidden">
                <div class="h-full bg-blue-500 transition-all duration-300" style="width:${pct}%"></div>
              </div>
            </div>
          </div>

          <div class="flex flex-col sm:flex-row sm:items-center gap-2 shrink-0 w-full sm:w-auto pt-2.5 sm:pt-0 border-t sm:border-t-0 border-[#18253a]">
            <div class="flex items-center gap-2 w-full sm:w-auto">
              <input type="number" step="any" data-custom-input="${g.id}" data-target-date="${dKey}" placeholder="Miktar" class="flex-1 sm:flex-none sm:w-24 bg-[#0c131f] border border-[#223450] px-3 py-2 text-xs font-semibold text-slate-200 focus:outline-none focus:border-blue-500 min-h-[38px] tabular-nums" title="Mevcut miktarı yazıp Enter'a bas (sıfırlamak için 0)" />
              <div class="goal-stepper-group shrink-0">
                <button type="button" data-progress-goal="${g.id}" data-target-date="${dKey}" data-step="-${step}" class="text-xs text-slate-300" title="${step} ${escapeHtml(g.unit)} azalt">−5</button>
                <button type="button" data-progress-goal="${g.id}" data-target-date="${dKey}" data-step="${step}" class="text-xs text-slate-200" title="${step} ${escapeHtml(g.unit)} ekle">+5</button>
              </div>
            </div>
            <div class="flex items-center gap-1.5 w-full sm:w-auto justify-between sm:justify-end">
              <div class="flex items-center gap-1.5 flex-1 sm:flex-none">
                ${!done ? `
                  <button data-complete-goal="${g.id}" data-target-date="${dKey}" class="btn-primary flex-1 sm:flex-none px-4 py-2 text-xs font-semibold min-h-[38px] flex items-center justify-center">Tamamla</button>
                ` : `
                  <span class="px-3 py-2 rounded-xl text-xs font-semibold bg-[#132542] border border-[#2a4a7c] text-blue-200 flex items-center gap-1 min-h-[38px]">
                    <i data-lucide="check" class="w-3.5 h-3.5"></i> Tamam
                  </span>
                  <button data-undo-goal="${g.id}" data-target-date="${dKey}" class="btn-secondary flex-1 sm:flex-none px-3 py-2 text-xs font-semibold min-h-[38px] flex items-center justify-center gap-1" title="İşaretlemeyi geri al">
                    <i data-lucide="rotate-ccw" class="w-3.5 h-3.5"></i> Geri Al
                  </button>
                `}
              </div>
              <div class="flex items-center gap-1 shrink-0">
                <button data-edit-goal="${g.id}" class="p-2 rounded-xl hover:bg-[#1a2942] text-slate-400 hover:text-blue-300 transition min-h-[38px] min-w-[38px] flex items-center justify-center" title="Hedefi veya birimi düzenle">
                  <i data-lucide="pencil" class="w-4 h-4"></i>
                </button>
                ${!compact ? `
                <button data-delete-goal="${g.id}" class="p-2 rounded-xl hover:bg-[#1a2942] text-slate-500 hover:text-slate-200 transition min-h-[38px] min-w-[38px] flex items-center justify-center" title="Hedefi sil">
                  <i data-lucide="trash-2" class="w-4 h-4"></i>
                </button>
                ` : ''}
              </div>
            </div>
          </div>
        </div>
      `;
    }

    function renderQuests() {
      const todayKey = getTodayIso();
      if (!questSelectedDate || questSelectedDate > todayKey) questSelectedDate = todayKey;
      const isPast = questSelectedDate !== todayKey;
      const filtered = state.goals.filter((g) => {
        const freqOk = questFilter === 'all' || g.frequency === questFilter;
        const catOk = questCategoryFilter === 'all' || g.categoryId === questCategoryFilter;
        return freqOk && catOk;
      });
      const allDoneForDate = state.goals.length > 0 && state.goals.every((g) => isGoalCompletedOnDate(g, questSelectedDate));

      const subTabBar = `
        <div class="flex items-center justify-between gap-3 flex-wrap mb-4">
          <div class="inline-flex items-center rounded-full bg-[#080d16] border border-[#1d2d46] p-1">
            <button type="button" data-quests-subtab="goals" class="px-4 py-1.5 rounded-full text-xs sm:text-sm font-semibold transition ${questsSubTab === 'goals' ? 'bg-blue-600 text-white shadow-sm' : 'text-slate-400 hover:text-slate-200'}">
              Hedefler <span class="opacity-75 tabular-nums">(${state.goals.length})</span>
            </button>
            <button type="button" data-quests-subtab="categories" class="px-4 py-1.5 rounded-full text-xs sm:text-sm font-semibold transition ${questsSubTab === 'categories' ? 'bg-blue-600 text-white shadow-sm' : 'text-slate-400 hover:text-slate-200'}">
              Kategoriler <span class="opacity-75 tabular-nums">(${state.categories.length})</span>
            </button>
          </div>
          ${questsSubTab === 'goals' ? `
            <button id="btn-quests-add-goal" class="btn-primary px-3.5 py-2 text-xs font-semibold flex items-center gap-1.5">
              <i data-lucide="plus" class="w-3.5 h-3.5"></i> Yeni Hedef
            </button>
          ` : `
            <button id="btn-open-cat-modal" class="btn-primary px-3.5 py-2 text-xs font-semibold flex items-center gap-1.5">
              <i data-lucide="plus" class="w-3.5 h-3.5"></i> Yeni Kategori
            </button>
          `}
        </div>
      `;

      if (questsSubTab === 'categories') {
        return `
          <div>
            ${subTabBar}
            ${renderCategories(true)}
          </div>
        `;
      }

      return `
        <div>
          ${subTabBar}
          <div class="panel-card p-4 sm:p-5">
            <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
              <div>
                <h2 class="text-base font-bold text-slate-100">Hedeflerim</h2>
                <p class="text-xs text-slate-400">Sürükleyerek sırayı değiştirebilir, tarih kutusundan geçmiş günlere veri girebilirsin.</p>
              </div>
              <div class="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2 w-full sm:w-auto">
                <div class="flex items-center gap-1.5 w-full sm:w-auto">
                  <input type="date" id="quest-date-picker" value="${questSelectedDate}" max="${todayKey}" class="flex-1 sm:flex-none bg-[#080d16] border border-[#1f304a] px-3 py-2 text-xs font-medium text-slate-200 focus:outline-none focus:border-blue-500 min-h-[38px]" title="Tarih seç (yalnızca bugün ve geçmiş günler)" />
                  ${isPast ? `<button type="button" id="btn-quest-date-today" class="btn-secondary px-3 py-2 text-xs font-semibold min-h-[38px]" title="Bugüne dön">Bugün</button>` : ''}
                </div>
                <div class="grid grid-cols-2 sm:flex items-center gap-2 w-full sm:w-auto">
                  <select id="filter-quest-freq" class="bg-[#080d16] border border-[#1f304a] px-3 py-2 text-xs font-medium text-slate-200 min-h-[38px]">
                    <option value="all" ${questFilter === 'all' ? 'selected' : ''}>Tüm Sıklıklar</option>
                    <option value="daily" ${questFilter === 'daily' ? 'selected' : ''}>Günlük</option>
                    <option value="weekly" ${questFilter === 'weekly' ? 'selected' : ''}>Haftalık</option>
                  </select>
                  <select id="filter-quest-cat" class="bg-[#080d16] border border-[#1f304a] px-3 py-2 text-xs font-medium text-slate-200 min-h-[38px]">
                    <option value="all">Tüm Kategoriler</option>
                    ${state.categories.map((c) => `<option value="${c.id}" ${questCategoryFilter === c.id ? 'selected' : ''}>${escapeHtml(c.name)}</option>`).join('')}
                  </select>
                </div>
                ${state.goals.length > 0 ? (
                  allDoneForDate
                    ? `<button data-undo-all data-target-date="${questSelectedDate}" class="btn-secondary w-full sm:w-auto px-3.5 py-2 text-xs font-semibold min-h-[38px] flex items-center justify-center gap-1.5"><i data-lucide="rotate-ccw" class="w-3.5 h-3.5"></i> Tümünü Geri Al</button>`
                    : `<button data-complete-all data-target-date="${questSelectedDate}" class="btn-secondary w-full sm:w-auto px-3.5 py-2 text-xs font-semibold min-h-[38px] flex items-center justify-center gap-1.5"><i data-lucide="check-check" class="w-3.5 h-3.5"></i> Tümünü Tamamla</button>`
                ) : ''}
              </div>
            </div>

            ${isPast ? `
              <div class="mb-3 rounded-xl border border-blue-500/30 bg-blue-500/10 px-3 py-2 text-xs text-blue-300 flex items-center justify-between gap-2">
                <span><strong>${formatDateTr(questSelectedDate)}</strong> tarihi için veri giriyorsun. Yapılan değişiklikler bu tarihe kaydedilir.</span>
                <button id="btn-quest-date-today-banner" class="underline font-medium shrink-0">Bugüne Dön</button>
              </div>
            ` : ''}

            <div class="space-y-2.5" id="quests-sortable-list" data-sortable-goals>
              ${filtered.map((g) => renderGoalRow(g, false, questSelectedDate)).join('') || `
                <div class="text-center py-10 border border-dashed border-[#223450] rounded-xl">
                  <p class="text-sm text-slate-400 mb-3">Bu filtreye uygun hedef bulunamadı.</p>
                  <button id="btn-empty-add-goal" class="btn-primary px-4 py-2 text-xs font-medium">+ Yeni Hedef Ekle</button>
                </div>
              `}
            </div>
          </div>
        </div>
      `;
    }

    function renderCategories(compactHeader = false) {
      return `
        <div class="panel-card rounded-xl p-4 sm:p-5">
          <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5">
            <div>
              <h2 class="text-base font-semibold text-slate-100">Kategoriler</h2>
              <p class="text-xs text-slate-400">Oluşturduğun kategoride bir hedef belirlediğinde radar grafiğine otomatik köşe olarak eklenir.</p>
            </div>
            ${!compactHeader ? `<button id="btn-open-cat-modal" class="btn-primary px-4 py-2 text-xs font-medium flex items-center gap-1.5 shrink-0">
              <i data-lucide="plus" class="w-4 h-4"></i>
              Yeni Kategori
            </button>` : ''}
          </div>

          ${state.categories.length === 0 ? `
            <div class="text-center py-12 border border-dashed border-[#223450] rounded-xl">
              <p class="text-sm text-slate-300 font-medium mb-1">Henüz kategori eklenmedi</p>
              <p class="text-xs text-slate-500 mb-4">Genel Bakış ekranındaki örümcek ağı şimdilik boş şablon olarak görünüyor.</p>
              <button id="btn-empty-add-cat" class="btn-primary px-4 py-2 rounded-lg text-xs font-medium">+ İlk Kategoriyi Ekle</button>
            </div>
          ` : `
          <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            ${state.categories.map((cat) => {
              const idle = getDaysIdle(cat);
              const isDecaying = idle >= 3;
              const goalCount = state.goals.filter((g) => g.categoryId === cat.id).length;
              return `
                <div class="rounded-xl border ${isDecaying ? 'border-[#2e405c] bg-[#0a101b]' : 'border-[#1a2940] bg-[#080d16]'} p-4 flex flex-col justify-between gap-3">
                  <div>
                    <div class="flex items-start justify-between gap-2 mb-2">
                      <h3 class="font-semibold text-slate-100 text-sm">${escapeHtml(cat.name)}</h3>
                      <button data-delete-cat="${cat.id}" class="p-1 rounded hover:bg-[#1a2942] text-slate-500 hover:text-slate-200 transition" title="Kategoriyi sil">
                        <i data-lucide="trash-2" class="w-4 h-4"></i>
                      </button>
                    </div>
                    <div class="flex items-baseline gap-1.5 mb-2">
                      <span class="text-2xl font-semibold ${isDecaying ? 'text-slate-300' : 'text-blue-300'}">${Math.round(cat.power)}</span>
                      <span class="text-xs text-slate-500">/ 100 · Zirve ${Math.round(cat.peakPower || cat.power)}</span>
                    </div>
                    <div class="h-1.5 rounded-full bg-[#152236] overflow-hidden mb-3">
                      <div class="h-full rounded-full ${isDecaying ? 'bg-slate-500' : 'bg-blue-500'}" style="width:${cat.power}%"></div>
                    </div>
                    <div class="rounded bg-[#0c131f] px-2.5 py-1.5 border border-[#19263b] text-[11px] flex items-center justify-between">
                      <span class="text-slate-500">Son Aktivite</span>
                      <span class="font-medium ${isDecaying ? 'text-slate-400' : 'text-blue-300'}">${idle === 0 ? 'Bugün' : idle + ' gün önce'}</span>
                    </div>
                  </div>
                  ${(() => {
                    const linkedGoals = state.goals.filter((g) => g.categoryId === cat.id);
                    const isOpen = expandedCategoryIds.has(cat.id);
                    return `
                      <div class="text-[11px] flex items-center justify-between pt-2 border-t border-[#18253a]">
                        <button type="button" data-toggle-cat-goals="${cat.id}" class="cat-goals-toggle ${isOpen ? 'is-open' : ''} inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md font-medium cursor-pointer" title="Bağlı hedefleri göster/gizle">
                          <span>${linkedGoals.length} bağlı hedef</span>
                          <i data-lucide="${isOpen ? 'chevron-up' : 'chevron-down'}" class="w-3.5 h-3.5"></i>
                        </button>
                        <span class="text-slate-500">Seri: <strong class="text-slate-300">${cat.streak || 0}</strong></span>
                      </div>
                      ${isOpen ? `
                        <div class="cat-linked-list mt-2 pt-2 space-y-1.5">
                          ${linkedGoals.length === 0
                            ? `<p class="text-[11px] text-slate-500">Bu kategoriye bağlı hedef yok.</p>`
                            : linkedGoals.map((lg) => {
                                const lgDone = isGoalCompletedOnDate(lg, getTodayIso());
                                return `
                                  <div class="cat-linked-row rounded-md px-2.5 py-1.5 flex items-center justify-between gap-2 text-[11px]">
                                    <span class="cat-linked-title ${lgDone ? 'is-done' : ''} font-medium truncate">${escapeHtml(lg.title)}</span>
                                    <span class="cat-linked-meta shrink-0">${formatNumber(lg.progress || 0)}/${formatNumber(lg.target)} ${escapeHtml(lg.unit)} · ${lg.frequency === 'daily' ? 'Günlük' : 'Haftalık'}</span>
                                  </div>
                                `;
                              }).join('')}
                        </div>
                      ` : ''}
                    `;
                  })()}
                </div>
              `;
            }).join('')}
          </div>
          `}
        </div>
      `;
    }

    function renderArchetypeView() {
      const archetype = computeArchetype();
      const overall = getOverallPower();
      const level = getPlayerLevel();
      const rank = getRank(level);
      const playerClass = computePlayerClass(level, rank, state.globalStreak || 0);

      return `
        <div class="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div class="panel-card rounded-xl p-5 sm:p-6 lg:col-span-7">
            <div class="flex items-center justify-between gap-2 flex-wrap mb-3">
              <span class="text-xs font-medium text-slate-400">Kişilik Profili</span>
              <div class="flex items-center gap-2 flex-wrap">
                <span class="px-2.5 py-1 rounded-md text-xs sm:text-sm font-bold bg-[#101e36] border border-[#2b4c7e] text-slate-100">
                  Sv.<span class="text-blue-300">${level}</span><span class="text-[11px] font-normal text-slate-400"> / 100</span>
                </span>
                <span class="px-2.5 py-1 rounded-md text-xs sm:text-sm font-bold bg-[#111e33] border border-[#2b4c7e] text-blue-300">${rank.code} ${rank.label}</span>
                <span class="class-badge px-2.5 py-1 rounded-md text-xs font-semibold bg-[#0e1a2e] border border-[#243b5e] text-blue-200">${escapeHtml(playerClass.title)}</span>
              </div>
            </div>
            <h2 class="text-2xl sm:text-3xl font-semibold text-slate-100 mb-1">${escapeHtml(archetype.name)}</h2>
            <p class="text-sm font-medium text-blue-400 mb-4">${escapeHtml(archetype.subtitle)}</p>
            <p class="archetype-desc text-sm sm:text-base leading-relaxed mb-6 rounded-lg bg-[#080d16] border border-[#223450] px-4 py-3.5" >${escapeHtml(archetype.description)}</p>

            <h3 class="text-xs font-medium text-slate-400 mb-2.5">Değerlendirme</h3>
            <div class="space-y-2 mb-5">
              ${archetype.strengths.map((s) => `
                <div class="flex items-center gap-2.5 text-sm text-slate-200 bg-[#080d16] border border-[#19263b] rounded-lg px-3.5 py-2.5">
                  <i data-lucide="check" class="w-4 h-4 text-blue-400 shrink-0"></i>
                  <span>${escapeHtml(s)}</span>
                </div>
              `).join('')}
              <div class="flex items-center gap-2.5 text-sm text-slate-300 bg-[#080d16] border border-[#263854] rounded-lg px-3.5 py-2.5">
                <i data-lucide="info" class="w-4 h-4 text-slate-400 shrink-0"></i>
                <span>${escapeHtml(archetype.attention)}</span>
              </div>
            </div>

            <div class="rounded-lg bg-[#0f1a2b] border border-[#213554] p-4">
              <p class="text-xs font-medium text-blue-300 mb-1">Odak Önerisi</p>
              <p class="text-sm text-slate-200">${escapeHtml(archetype.advice)}</p>
            </div>
          </div>

          <div class="panel-card rounded-xl p-5 sm:p-6 lg:col-span-5 flex flex-col gap-5">
            <div>
              <h3 class="text-sm font-semibold text-slate-100 mb-2">Kategori Radar Ağı</h3>
              <div class="relative h-64 w-full">
                <canvas id="archetype-radar-chart"></canvas>
              </div>
            </div>
            <div>
            <h3 class="text-sm font-semibold text-slate-100 mb-3">Ölçüm Özeti</h3>
            <div class="space-y-4">
              <div class="rounded-lg bg-[#080d16] border border-[#19263b] p-3.5">
                <div class="flex justify-between text-xs mb-1.5">
                  <span class="text-slate-400">Genel Skor Ortalama</span>
                  <span class="text-blue-300 font-semibold">${overall} / 100</span>
                </div>
                <div class="h-2 rounded-full bg-[#152236] overflow-hidden">
                  <div class="h-full bg-blue-500" style="width:${overall}%"></div>
                </div>
              </div>

              <div class="rounded-lg bg-[#080d16] border border-[#19263b] p-3.5">
                <div class="flex justify-between text-xs mb-1.5">
                  <span class="text-slate-400">Kategori Dengesi</span>
                  <span class="text-blue-300 font-semibold">%${archetype.balanceScore}</span>
                </div>
                <div class="h-2 rounded-full bg-[#152236] overflow-hidden">
                  <div class="h-full bg-blue-400" style="width:${archetype.balanceScore}%"></div>
                </div>
              </div>

              <div class="rounded-lg bg-[#080d16] border border-[#19263b] p-3.5">
                <span class="text-xs font-medium text-slate-300 block mb-2">Profil Nasıl Hesaplanır?</span>
                <ul class="text-xs text-slate-400 space-y-1.5 list-disc list-inside leading-relaxed">
                  <li>En yüksek puanlı iki kategorinin bileşimi kişilik profilini belirler.</li>
                  <li>Kategoriler birbirine yakın ve 60+ ortalamadaysa <strong class="text-slate-200">Dengeli Gelişimci</strong> atanır.</li>
                  <li>Pasif kalan kategoriler dikkat noktası olarak öne çıkar.</li>
                </ul>
              </div>
            </div>
            </div>
          </div>
        </div>
      `;
    }

    function renderProgressRadarChart() {
      progressRadarInstance = renderRadarInto('progress-radar-chart', progressRadarInstance);
    }

    function renderTallyRangeButtons() {
      const options = [
        { id: 'daily', label: 'Hafta' },
        { id: 'weekly', label: 'Ay' },
        { id: 'yearly', label: 'Yıl' },
      ];
      return `
        <div class="inline-flex items-center rounded-lg p-0.5 bg-[#070c14] border border-[#1a2940] gap-0.5" role="group" aria-label="Çetele aralığı">
          ${options.map((opt) => `
            <button type="button" data-tally-range="${opt.id}" class="px-2.5 py-1 rounded-md text-[11px] sm:text-xs font-semibold border transition cursor-pointer ${
              tallyRange === opt.id ? 'range-btn-active' : 'range-btn-idle border-transparent'
            }">${opt.label}</button>
          `).join('')}
        </div>
      `;
    }

    function renderChartRangeButtons() {
      const options = [
        { id: 'weekly', label: 'Hafta' },
        { id: 'monthly', label: 'Ay' },
        { id: 'yearly', label: 'Yıl' },
      ];
      return `
        <div class="inline-flex items-center rounded-lg p-0.5 bg-[#070c14] border border-[#1a2940] gap-0.5" role="group" aria-label="Grafik aralığı">
          ${options.map((opt) => `
            <button type="button" data-chart-range="${opt.id}" class="px-2.5 py-1 rounded-md text-[11px] sm:text-xs font-semibold border transition cursor-pointer ${
              chartRange === opt.id ? 'range-btn-active' : 'range-btn-idle border-transparent'
            }">${opt.label}</button>
          `).join('')}
        </div>
      `;
    }

    function renderProgressChart() {
      const canvas = document.getElementById('progress-chart');
      if (!canvas) return;
      if (progressChartInstance) progressChartInstance.destroy();

      const isLight = document.documentElement.classList.contains('light');
      const monthsTr = ['Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz', 'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara'];
      const weekdaysShortTr = ['Paz', 'Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt'];
      const labels = [];
      const data = [];
      const now = new Date();
      now.setHours(0, 0, 0, 0);

      if (chartRange === 'weekly') {
        const weekDates = getCurrentWeekDates();
        weekDates.forEach((d) => {
          const key = formatIsoDate(d);
          labels.push(`${weekdaysShortTr[d.getDay()]} ${d.getDate()}`);
          data.push(d > now ? 0 : getEffectiveDayCount(key));
        });
      } else if (chartRange === 'monthly') {
        const monthDates = getCurrentMonthDates();
        monthDates.forEach((d) => {
          const key = formatIsoDate(d);
          labels.push(`${d.getDate()}`);
          data.push(d > now ? 0 : getEffectiveDayCount(key));
        });
      } else {
        const year = now.getFullYear();
        for (let m = 0; m < 12; m += 1) {
          const lastDay = new Date(year, m + 1, 0).getDate();
          let sum = 0;
          for (let day = 1; day <= lastDay; day += 1) {
            const d = new Date(year, m, day);
            d.setHours(0, 0, 0, 0);
            if (d <= now) sum += getEffectiveDayCount(formatIsoDate(d));
          }
          labels.push(monthsTr[m]);
          data.push(sum);
        }
      }

      progressChartInstance = new Chart(canvas.getContext('2d'), {
        type: 'bar',
        data: {
          labels,
          datasets: [{
            label: 'Tamamlanan Hedef',
            data,
            backgroundColor: isLight ? 'rgba(37, 99, 235, 0.72)' : 'rgba(59, 130, 246, 0.78)',
            borderColor: isLight ? '#1d4ed8' : '#60a5fa',
            borderWidth: 1,
            borderRadius: 5,
            maxBarThickness: 32,
          }],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          scales: {
            y: {
              beginAtZero: true,
              ticks: { stepSize: 1, color: '#64748b', font: { size: 11 } },
              grid: { color: isLight ? '#e2e8f0' : '#18253a' },
            },
            x: {
              ticks: { color: isLight ? '#475569' : '#94a3b8', font: { size: 10 }, maxRotation: 0, autoSkip: true },
              grid: { display: false },
            },
          },
          plugins: {
            legend: { display: false },
          },
        },
      });
    }

    function renderProgressView() {
      const now = new Date();
      now.setHours(0, 0, 0, 0);
      const todayKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
      const monthsTr = ['Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz', 'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara'];
      const weekdaysTr = ['Paz', 'Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt'];
      const streak = state.globalStreak || 0;
      const streakLitClass = streak >= 1 ? 'streak-lit' : '';

      const tallyMeta = {
        daily: { title: 'Çetele · Hafta' },
        weekly: { title: 'Çetele · Ay' },
        yearly: { title: 'Çetele · Yıl' },
      }[tallyRange];

      const chartMeta = {
        weekly: { title: 'Hedef Grafiği · Hafta', sub: 'Bu haftaki (Pzt–Paz) tamamlanan hedef sayısı' },
        monthly: { title: 'Hedef Grafiği · Ay', sub: 'Bu aydaki tamamlanan hedef sayısı' },
        yearly: { title: 'Hedef Grafiği · Yıl', sub: 'Bu yıldaki (Oca–Ara) aylık tamamlama sayın' },
      }[chartRange];

      let tallyBodyHtml = '';
      let summaryText = '';

      if (tallyRange === 'daily') {
        // Bu takvim haftası: Pazartesi -> Pazar (sadece renk değişimi, tik yok)
        const weekDates = getCurrentWeekDates();
        const days = [];
        let activeDays = 0;
        let totalDone = 0;
        weekDates.forEach((d) => {
          const key = formatIsoDate(d);
          const isFuture = d > now;
          const count = isFuture ? 0 : getEffectiveDayCount(key);
          if (!isFuture && count > 0) {
            activeDays += 1;
            totalDone += count;
          }
          let lvl = 0;
          if (count >= 5) lvl = 4;
          else if (count >= 3) lvl = 3;
          else if (count === 2) lvl = 2;
          else if (count === 1) lvl = 1;
          days.push({
            dayName: weekdaysTr[d.getDay()],
            dayNum: d.getDate(),
            monthShort: monthsTr[d.getMonth()],
            label: formatDateTr(key),
            count,
            lvl,
            isFuture,
            isToday: key === todayKey,
          });
        });
        summaryText = `Bu hafta (Pzt–Paz): ${totalDone} hedef tamamlama · ${activeDays} aktif gün`;
        tallyBodyHtml = `
          <div class="w-full h-full flex items-center">
            <div class="grid grid-cols-7 gap-2 sm:gap-3 w-full px-[2px]">
              ${days.map((d) => `
                <div class="flex flex-col items-center gap-1.5 min-w-0">
                  <span class="text-[10px] sm:text-xs font-medium ${d.isToday ? 'text-blue-300' : 'text-slate-500'} whitespace-nowrap">${d.dayName}</span>
                  <div title="${d.label} · ${d.isFuture ? 'Gelecek gün' : `${d.count} hedef tamamlandı`}" class="gh-lvl-${d.lvl} ${d.isToday ? 'gh-today' : ''} ${d.isFuture ? 'opacity-40' : ''} w-full h-[60px] sm:h-[68px] rounded-md flex items-center justify-center text-center transition">
                    <span class="text-sm sm:text-base font-semibold leading-none ${d.lvl > 0 ? 'text-white' : 'text-slate-300'}">${d.dayNum}</span>
                  </div>
                </div>
              `).join('')}
            </div>
          </div>
        `;
      } else if (tallyRange === 'weekly') {
        // Bu takvim ayı: 1'inden ayın son gününe kadar (sadece renk değişimi, tik yok)
        const monthDates = getCurrentMonthDates();
        const days = [];
        let activeDays = 0;
        let totalDone = 0;
        monthDates.forEach((d) => {
          const key = formatIsoDate(d);
          const isFuture = d > now;
          const count = isFuture ? 0 : getEffectiveDayCount(key);
          if (!isFuture && count > 0) {
            activeDays += 1;
            totalDone += count;
          }
          let lvl = 0;
          if (count >= 5) lvl = 4;
          else if (count >= 3) lvl = 3;
          else if (count === 2) lvl = 2;
          else if (count === 1) lvl = 1;
          days.push({
            dayNum: d.getDate(),
            monthShort: monthsTr[d.getMonth()],
            label: formatDateTr(key),
            count,
            lvl,
            isFuture,
            isToday: key === todayKey,
          });
        });
        summaryText = `${monthsTr[now.getMonth()]} ${now.getFullYear()}: ${totalDone} hedef tamamlama · ${activeDays} aktif gün`;
        tallyBodyHtml = `
          <div class="grid grid-cols-7 sm:grid-cols-10 md:grid-cols-11 gap-1.5 w-full h-full p-[2px] content-center">
            ${days.map((d) => `
              <div title="${d.label} · ${d.isFuture ? 'Gelecek gün' : `${d.count} hedef tamamlandı`}" class="gh-lvl-${d.lvl} ${d.isToday ? 'gh-today' : ''} ${d.isFuture ? 'opacity-35' : ''} rounded-md h-9 sm:h-10 flex items-center justify-center text-center transition min-w-0">
                <span class="text-[11px] sm:text-xs font-semibold leading-none ${d.lvl > 0 ? 'text-white' : 'text-slate-300'}">${d.dayNum}</span>
              </div>
            `).join('')}
          </div>
        `;
      } else {
        // Tam 12 gerçek takvim ayı bloğu (Oca -> Ara): her ay yalnızca kendi günlerini ve kendi hafta sütunlarını içerir
        const year = now.getFullYear();
        let activeDays = 0;
        let totalCompletions = 0;
        const blocks = [];

        for (let m = 0; m < 12; m += 1) {
          const firstOfMonth = new Date(year, m, 1);
          const daysInMonth = new Date(year, m + 1, 0).getDate();
          const leadingBlanks = (firstOfMonth.getDay() + 6) % 7; // Pzt=0 ... Paz=6
          const colCount = Math.ceil((leadingBlanks + daysInMonth) / 7);
          const cols = [];

          for (let c = 0; c < colCount; c += 1) {
            const col = [];
            for (let r = 0; r < 7; r += 1) {
              const idx = c * 7 + r;
              const dayNum = idx - leadingBlanks + 1;
              if (dayNum < 1 || dayNum > daysInMonth) {
                col.push({ empty: true });
              } else {
                const d = new Date(year, m, dayNum);
                d.setHours(0, 0, 0, 0);
                const key = formatIsoDate(d);
                const isFuture = d > now;
                const count = isFuture ? 0 : getEffectiveDayCount(key);
                if (!isFuture && count > 0) {
                  activeDays += 1;
                  totalCompletions += count;
                }
                let lvl = 0;
                if (count >= 5) lvl = 4;
                else if (count >= 3) lvl = 3;
                else if (count === 2) lvl = 2;
                else if (count === 1) lvl = 1;
                col.push({
                  empty: false,
                  label: formatDateTr(key),
                  count,
                  lvl,
                  isFuture,
                  isToday: key === todayKey,
                });
              }
            }
            cols.push(col);
          }
          blocks.push({ lbl: monthsTr[m], cols, isLast: m === 11, colCount });
        }

        summaryText = `${year} yılı: ${totalCompletions} hedef tamamlama · ${activeDays} aktif gün`;
        tallyBodyHtml = `
          <div class="overflow-x-auto w-full h-full flex items-center">
            <div class="flex gap-[5px] w-full min-w-[780px] lg:min-w-0 px-[2px] py-[2px] h-[126px]">
              ${blocks.map((blk) => `
                <div class="flex flex-col min-w-0 ${blk.isLast ? '' : 'pr-[5px] border-r border-slate-400/20'}" style="flex: ${blk.colCount} 1 0%;">
                  <div class="text-[10px] text-slate-500 h-4 mb-1.5 leading-none whitespace-nowrap">${blk.lbl}</div>
                  <div class="grid gap-[3px] flex-1 min-h-0" style="grid-template-columns: repeat(${blk.colCount}, minmax(0, 1fr));">
                    ${blk.cols.map((col) => `
                      <div class="grid grid-rows-7 gap-[3px] min-w-0 h-full">
                        ${col.map((cell) => cell.empty
                          ? `<div class="rounded-[2px] bg-transparent border border-transparent"></div>`
                          : cell.isFuture
                            ? `<div title="${cell.label}" class="w-full h-full rounded-[3px] opacity-25 gh-lvl-0"></div>`
                            : `<div title="${cell.label} · ${cell.count} hedef tamamlandı" class="w-full h-full rounded-[3px] gh-lvl-${cell.lvl} ${cell.isToday ? 'gh-today' : ''} transition hover:scale-110"></div>`
                        ).join('')}
                      </div>
                    `).join('')}
                  </div>
                </div>
              `).join('')}
            </div>
          </div>
        `;
      }

      const progressSubBar = `
        <div class="flex items-center justify-between gap-3 flex-wrap mb-4">
          <div class="inline-flex items-center rounded-full bg-[#080d16] border border-[#1d2d46] p-1">
            <button type="button" data-progress-subtab="stats" class="px-4 py-1.5 rounded-full text-xs sm:text-sm font-semibold transition ${progressSubTab === 'stats' ? 'bg-blue-600 text-white shadow-sm' : 'text-slate-400 hover:text-slate-200'}">
              Çetele & Grafik
            </button>
            <button type="button" data-progress-subtab="analysis" class="px-4 py-1.5 rounded-full text-xs sm:text-sm font-semibold transition ${progressSubTab === 'analysis' ? 'bg-blue-600 text-white shadow-sm' : 'text-slate-400 hover:text-slate-200'}">
              Kişilik Analizi & Radar
            </button>
          </div>
        </div>
      `;

      if (progressSubTab === 'analysis') {
        return `
          <div>
            ${progressSubBar}
            ${renderArchetypeView()}
          </div>
        `;
      }

      return `
        <div>
          ${progressSubBar}
          <div class="space-y-3.5">
          <!-- Compact Top Çetele (Fits above the fold with the Chart!) -->
          <div class="panel-card p-3.5 sm:p-4 w-full">
            <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-2.5">
              <div>
                <h2 class="text-sm sm:text-base font-bold text-slate-100">${tallyMeta.title}</h2>
                <p class="text-[11px] sm:text-xs text-slate-400">${summaryText}</p>
              </div>
              <div class="flex items-center gap-2 flex-wrap">
                ${renderTallyRangeButtons()}
                <div class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#111e33] border border-[#243b5e] text-xs font-bold text-blue-300 ${streakLitClass}" title="Hedef tamamlanan kesintisiz gün serisi">
                  <i data-lucide="flame" class="w-3.5 h-3.5 shrink-0"></i>
                  <span class="streak-text tabular-nums">Seri: ${streak}g</span>
                </div>
              </div>
            </div>
            <div class="w-full h-[132px] overflow-hidden p-0.5">
              ${tallyBodyHtml}
            </div>
            <div class="flex items-center justify-end gap-1.5 mt-2 text-[10px] text-slate-500">
              <span>Az</span>
              <span class="gh-legend-cell gh-lvl-0"></span>
              <span class="gh-legend-cell gh-lvl-1"></span>
              <span class="gh-legend-cell gh-lvl-2"></span>
              <span class="gh-legend-cell gh-lvl-3"></span>
              <span class="gh-legend-cell gh-lvl-4"></span>
              <span>Çok</span>
            </div>
          </div>

          <!-- Bento Second Row: Hedef Grafiği (Left) + Seviye & Toplam İlerlemem (Right) -->
          <div class="grid grid-cols-1 lg:grid-cols-12 gap-3.5">
            <div class="panel-card p-4 sm:p-5 lg:col-span-7 flex flex-col justify-between">
              <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-3">
                <div>
                  <h3 class="text-sm sm:text-base font-bold text-slate-100">${chartMeta.title}</h3>
                  <p class="text-[11px] sm:text-xs text-slate-400">${chartMeta.sub}</p>
                </div>
                ${renderChartRangeButtons()}
              </div>
              <div class="relative h-52 sm:h-56 w-full">
                <canvas id="progress-chart"></canvas>
              </div>
            </div>

            <div class="lg:col-span-5 flex flex-col gap-3.5">
              ${(() => {
                const lv = getPlayerLevel();
                const rk = getRank(lv);
                const xpp = getXpProgress();
                const pCls = computePlayerClass(lv, rk, streak);
                return `
                  <div class="panel-card p-4 grid grid-cols-2 divide-x divide-[#1f2b3d] rank-divider items-center min-w-0">
                    <div class="pr-3 sm:pr-4 flex flex-col justify-between h-full min-w-0">
                      <p class="text-[11px] font-semibold text-slate-400">Seviye</p>
                      <div class="flex items-baseline gap-1 my-0.5">
                        <span class="text-2xl sm:text-3xl font-extrabold text-slate-100 leading-none tabular-nums">${lv}</span>
                        <span class="text-xs text-slate-500">/ 100</span>
                      </div>
                      <div class="mt-1.5">
                        <div class="h-1.5 rounded-full bg-[#152236] overflow-hidden mb-1">
                          <div class="h-full bg-gradient-to-r from-blue-500 to-sky-400 rounded-full transition-all duration-300" style="width:${xpp.pct}%"></div>
                        </div>
                        <p class="text-[10px] text-slate-400 tabular-nums">${xpp.current} / ${xpp.needed} TP</p>
                      </div>
                    </div>
                    <div class="pl-3 sm:pl-4 flex flex-col items-center justify-center text-center min-w-0">
                      <span class="text-2xl sm:text-3xl font-extrabold text-blue-300 tracking-tight leading-none">${rk.code}</span>
                      <span class="text-[11px] font-semibold text-slate-300 mt-1 leading-tight">${rk.label}</span>
                      <span class="class-badge mt-1.5 inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-semibold bg-[#101c30] border border-[#2b4c7e] text-blue-200 max-w-full truncate" title="${escapeHtml(pCls.title)} (${escapeHtml(pCls.meta)})">
                        ${escapeHtml(pCls.title)}
                      </span>
                    </div>
                  </div>
                `;
              })()}

              <!-- Compact Lifetime Totals right beside Chart -->
              <div class="panel-card p-4 flex-1 flex flex-col min-h-0">
                <div class="flex items-center justify-between mb-2.5">
                  <h3 class="text-sm font-bold text-slate-100">Toplam İlerlemem</h3>
                  <span class="text-[11px] text-slate-400 tabular-nums">${state.goals.length} hedef</span>
                </div>
                <div class="space-y-2 max-h-[156px] overflow-y-auto pr-1">
                  ${state.goals.map((g) => {
                    const cat = getCategory(g.categoryId);
                    return `
                      <div class="flex items-center justify-between gap-2 rounded-xl bg-[#080d16] border border-[#18253a] px-3 py-2">
                        <div class="min-w-0">
                          <p class="text-xs font-semibold text-slate-100 truncate">${escapeHtml(g.title)}</p>
                          <p class="text-[10px] text-slate-400 truncate">${cat ? escapeHtml(cat.name) : 'Genel'}</p>
                        </div>
                        <div class="text-right shrink-0 tabular-nums">
                          <span class="text-sm font-bold text-blue-300">${formatNumber(g.totalLogged)}</span>
                          <span class="text-[10px] text-slate-400 ml-0.5">${escapeHtml(g.unit)}</span>
                        </div>
                      </div>
                    `;
                  }).join('') || '<p class="text-xs text-slate-500">Henüz hedef eklenmedi.</p>'}
                </div>
              </div>
            </div>
          </div>
          </div>
        </div>
      `;
    }

    function renderSettingsView() {
      const curUser = getCurrentUser();
      const isGuest = curUser.isGuest || !curUser.username;
      const displayName = isGuest ? 'Misafir' : curUser.username;
      const initial = displayName.trim().charAt(0).toLocaleUpperCase('tr-TR');
      const curTheme = getTheme();

      return `
        <div class="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          <!-- Hesap Kartı -->
          <div class="panel-card p-5 lg:col-span-6 flex flex-col justify-between gap-4">
            <div class="flex items-center gap-3.5 min-w-0">
              <div class="user-avatar-circle w-12 h-12 rounded-full flex items-center justify-center shrink-0 font-bold text-base select-none">
                ${escapeHtml(initial)}
              </div>
              <div class="min-w-0">
                <p class="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Hesap</p>
                <p class="text-base font-bold text-slate-100 truncate">${escapeHtml(displayName)}</p>
                <p class="text-xs text-slate-400 mt-0.5">${isGuest ? 'Misafir modu · Veriler yalnızca bu cihazda saklanır.' : 'Hesabın aktif · Verilerin hesabına bağlı.'}</p>
              </div>
            </div>
            <div class="pt-3 border-t border-[#18253a] flex items-center justify-end">
              <button type="button" id="btn-settings-open-auth" class="btn-primary w-full sm:w-auto px-4 py-2.5 text-xs font-semibold flex items-center justify-center gap-1.5">
                <i data-lucide="user" class="w-4 h-4"></i>
                ${isGuest ? 'Giriş Yap / Kayıt Ol' : 'Hesabı Yönet'}
              </button>
            </div>
          </div>

          <!-- Tema Kartı -->
          <div class="panel-card p-5 lg:col-span-6">
            <div class="mb-3.5">
              <p class="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Görünüm</p>
              <h3 class="text-base font-bold text-slate-100 mt-0.5">Tema Seçimi</h3>
            </div>
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button type="button" data-set-theme="dark" class="settings-theme-card ${curTheme === 'dark' ? 'is-active' : ''} text-left flex items-center justify-between gap-3">
                <div class="flex items-center gap-3 min-w-0">
                  <span class="settings-preview-dark w-10 h-10 rounded-xl flex items-center justify-center shrink-0">
                    <i data-lucide="moon" class="w-5 h-5"></i>
                  </span>
                  <div class="min-w-0">
                    <p class="text-sm font-bold text-slate-100 truncate">Koyu Tema</p>
                    <p class="text-[11px] text-slate-400 truncate">Gece görünümü</p>
                  </div>
                </div>
                ${curTheme === 'dark' ? '<span class="w-5 h-5 rounded-full bg-blue-500 text-white flex items-center justify-center shrink-0"><i data-lucide="check" class="w-3.5 h-3.5"></i></span>' : ''}
              </button>

              <button type="button" data-set-theme="light" class="settings-theme-card ${curTheme === 'light' ? 'is-active' : ''} text-left flex items-center justify-between gap-3">
                <div class="flex items-center gap-3 min-w-0">
                  <span class="settings-preview-light w-10 h-10 rounded-xl flex items-center justify-center shrink-0">
                    <i data-lucide="sun" class="w-5 h-5"></i>
                  </span>
                  <div class="min-w-0">
                    <p class="text-sm font-bold text-slate-100 truncate">Açık Tema</p>
                    <p class="text-[11px] text-slate-400 truncate">Gündüz görünümü</p>
                  </div>
                </div>
                ${curTheme === 'light' ? '<span class="w-5 h-5 rounded-full bg-blue-500 text-white flex items-center justify-center shrink-0"><i data-lucide="check" class="w-3.5 h-3.5"></i></span>' : ''}
              </button>
            </div>
          </div>
        </div>
      `;
    }

    function renderSimulateView() {
      const overall = getOverallPower();
      const level = getPlayerLevel();
      const rank = getRank(level);
      const archetype = computeArchetype();
      const isSimActive = Boolean(simBackup);

      return `
        <div class="space-y-5">
          <!-- Controls -->
          <div class="panel-card rounded-xl p-5">
            <div class="flex items-center justify-between gap-3 mb-2 flex-wrap">
              <div class="flex items-center gap-2.5 flex-wrap">
                <h2 class="text-base font-semibold text-slate-100">Simülasyon</h2>
                <span class="px-2.5 py-0.5 rounded bg-[#111e33] border border-[#243b5e] text-xs font-medium text-blue-300">Simüle Gün: ${state.simDay}</span>
                ${isSimActive ? `<span class="px-2.5 py-0.5 rounded bg-[#132542] border border-[#2a4a7c] text-[11px] font-medium text-blue-200">Önizleme Aktif</span>` : ''}
              </div>
            </div>
            <p class="text-xs sm:text-sm text-slate-400 mb-4">
              Aşağıdan yapmak istediğin hedefleri işaretle (veya günlük miktar yaz), sonra gün ilerletmeye bas. Seçmediklerin pasif sayılıp geriler, seçtiklerin ise her gün düzenli yapılmış gibi gelişir.
            </p>
            <div class="flex flex-wrap items-center gap-2">
              <button data-sim-skip="1" class="btn-secondary px-3.5 py-2 rounded-lg text-xs sm:text-sm font-medium">+1 Gün İlerlet</button>
              <button data-sim-skip="5" class="btn-secondary px-3.5 py-2 rounded-lg text-xs sm:text-sm font-medium">+5 Gün İlerlet</button>
              <button data-sim-skip="10" class="btn-primary px-3.5 py-2 rounded-lg text-xs sm:text-sm font-medium">+10 Gün İlerlet</button>
              <button id="btn-sim-reset" class="btn-secondary px-3.5 py-2 rounded-lg text-xs sm:text-sm font-medium">Simülasyonu Sıfırla</button>
            </div>
          </div>

          <!-- Summary + Radar Chart -->
          <div class="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div class="panel-card rounded-xl p-5 lg:col-span-5 flex flex-col justify-between gap-4">
              <div>
                <h3 class="text-sm font-semibold text-slate-100 mb-3">Genel Bakış Özeti</h3>
                <div class="grid grid-cols-2 gap-3 mb-4">
                  <div class="rounded-lg bg-[#080d16] border border-[#19263b] p-3">
                    <p class="text-[11px] text-slate-400 mb-0.5">Genel Skor</p>
                    <p class="text-xl font-semibold text-blue-300">${overall} <span class="text-xs text-slate-500">/100</span></p>
                  </div>
                  <div class="rounded-lg bg-[#080d16] border border-[#19263b] p-3">
                    <p class="text-[11px] text-slate-400 mb-0.5">Seviye</p>
                    <p class="text-xl font-semibold text-slate-100">${level}<span class="text-xs font-normal text-slate-500">/100</span> · <span class="text-sm font-medium text-blue-300">${rank.code}</span></p>
                  </div>
                  <div class="rounded-lg bg-[#080d16] border border-[#19263b] p-3">
                    <p class="text-[11px] text-slate-400 mb-0.5">Denge</p>
                    <p class="text-xl font-semibold text-slate-100">%${archetype.balanceScore}</p>
                  </div>
                  <div class="rounded-lg bg-[#080d16] border border-[#19263b] p-3">
                    <p class="text-[11px] text-slate-400 mb-0.5">Pasif Alan</p>
                    <p class="text-xl font-semibold text-slate-100">${archetype.decayingCats.length}</p>
                  </div>
                </div>
                <div class="rounded-lg bg-[#080d16] border border-[#223450] p-3.5">
                  <p class="text-[11px] text-slate-400 mb-0.5">Tahmini Kişilik Profili</p>
                  <p class="text-sm font-semibold text-slate-100">${escapeHtml(archetype.name)}</p>
                  <p class="text-xs text-blue-400 mt-0.5">${escapeHtml(archetype.subtitle)}</p>
                </div>
              </div>
            </div>

            <div class="panel-card rounded-xl p-5 lg:col-span-7">
              <h3 class="text-sm font-semibold text-slate-100 mb-2">Simülasyon Radar Ağı</h3>
              <div class="relative h-72 w-full">
                <canvas id="sim-radar-chart"></canvas>
              </div>
            </div>
          </div>

          <!-- Goals Only Simulator Checklist -->
          <div class="panel-card rounded-xl p-5">
            <div class="flex items-center justify-between gap-3 mb-4 flex-wrap">
              <div>
                <h3 class="text-sm font-semibold text-slate-100">Hedeflerim</h3>
                <p class="text-xs text-slate-400">Hangi hedefleri kaç miktar yapacağını seç, ardından yukarıdan gün ilerlet.</p>
              </div>
              <div class="flex items-center gap-2">
                <button id="btn-sim-select-all" class="btn-secondary px-3 py-1.5 rounded-lg text-xs font-medium">Tümünü Seç</button>
                <button id="btn-sim-clear-all" class="btn-secondary px-3 py-1.5 rounded-lg text-xs font-medium">Seçimi Temizle</button>
              </div>
            </div>
            <div class="space-y-2.5">
              ${state.goals.map((g) => {
                const checked = Boolean(simSelectedGoals[g.id]);
                const val = simGoalInputs[g.id] || '';
                return `
                  <div class="rounded-lg border ${checked ? 'border-[#254470] bg-[#0e192a]' : 'border-[#1a2940] bg-[#080d16]'} p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <label class="flex items-start gap-3 min-w-0 cursor-pointer flex-1">
                      <input type="checkbox" data-sim-check="${g.id}" ${checked ? 'checked' : ''} class="mt-1 w-4 h-4 accent-blue-500 rounded cursor-pointer" />
                      <div class="min-w-0">
                        <p class="text-sm font-medium text-slate-100 truncate">${escapeHtml(g.title)}</p>
                        ${g.subtitle ? `<p class="text-xs text-slate-400 truncate">${escapeHtml(g.subtitle)}</p>` : ''}
                        <p class="text-[11px] text-slate-500 mt-0.5">Hedef: ${formatNumber(g.target)} ${escapeHtml(g.unit)} · ${g.frequency === 'daily' ? 'Günlük' : 'Haftalık'} · <span class="text-blue-300">Toplam: ${formatNumber(g.totalLogged)} ${escapeHtml(g.unit)}</span></p>
                      </div>
                    </label>
                    <div class="flex items-center gap-2 shrink-0 pl-7 sm:pl-0">
                      <input type="number" min="0" step="any" data-sim-goal-input="${g.id}" value="${val}" placeholder="${formatNumber(g.target)}" class="w-24 rounded-md bg-[#0c131f] border border-[#223450] px-2.5 py-1.5 text-xs text-slate-200 focus:outline-none focus:border-blue-500" />
                      <span class="text-xs text-slate-400 whitespace-nowrap">${escapeHtml(g.unit)}</span>
                    </div>
                  </div>
                `;
              }).join('') || '<p class="text-xs text-slate-500">Henüz hedef eklenmedi.</p>'}
            </div>
          </div>
        </div>
      `;
    }

    function renderLogView() {
      return `
        <div class="panel-card rounded-xl p-4 sm:p-5">
          <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
            <div>
              <h2 class="text-base font-semibold text-slate-100">Günlük & Veri Yedekleme</h2>
              <p class="text-xs text-slate-400">Verilerin tarayıcında saklanır. İstersen JSON olarak yedekleyip geri yükleyebilirsin.</p>
            </div>
            <div class="flex flex-wrap items-center gap-2">
              <button id="btn-export-json" class="btn-secondary px-3 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5">
                <i data-lucide="download" class="w-3.5 h-3.5"></i> Dışa Aktar
              </button>
              <button id="btn-import-json" class="btn-secondary px-3 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5">
                <i data-lucide="upload" class="w-3.5 h-3.5"></i> İçe Aktar
              </button>
              <button id="btn-reset-demo" class="btn-secondary px-3 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5">
                <i data-lucide="rotate-ccw" class="w-3.5 h-3.5"></i> Sıfırla
              </button>
            </div>
          </div>

          <div class="space-y-2 max-h-[460px] overflow-y-auto pr-1">
            ${state.logs.map((l) => `
              <div class="border border-[#18253a] bg-[#080d16] rounded-lg px-3.5 py-2.5 text-xs flex items-start gap-3 ${l.type === 'decay' ? 'text-slate-400' : 'text-slate-200'}">
                <span class="text-[11px] font-medium text-blue-400/90 shrink-0">Gün ${l.day}</span>
                <span>${escapeHtml(l.text)}</span>
              </div>
            `).join('')}
          </div>
        </div>
      `;
    }

    function syncCustomUnitVisibility() {
      const unitVal = document.getElementById('goal-unit').value;
      const wrap = document.getElementById('goal-custom-unit-wrap');
      if (unitVal === '__custom__') {
        wrap.classList.remove('hidden');
      } else {
        wrap.classList.add('hidden');
      }
    }

    function openGoalModal(goalId = null) {
      editingGoalId = goalId;
      const select = document.getElementById('goal-category');
      const hasTechCat = state.categories.some((c) => c.name.toLocaleLowerCase('tr-TR') === 'teknoloji');
      select.innerHTML = `<option value="__auto__">Otomatik (başlığa göre)</option>` +
        state.categories.map((c) => `<option value="${c.id}">${escapeHtml(c.name)}</option>`).join('') +
        (hasTechCat ? '' : `<option value="__preset_cat__:Teknoloji">Teknoloji</option>`) +
        `<option value="__new_cat__">+ Yeni kategori oluştur...</option>`;
      const newCatWrap = document.getElementById('goal-new-cat-wrap');
      const newCatInput = document.getElementById('goal-new-cat-name');
      if (newCatWrap) newCatWrap.classList.add('hidden');
      if (newCatInput) newCatInput.value = '';
      const autoHint = document.getElementById('goal-auto-hint');
      if (autoHint) autoHint.classList.add('hidden');

      const titleEl = document.getElementById('goal-modal-title');
      const unitSelect = document.getElementById('goal-unit');
      const customInput = document.getElementById('goal-custom-unit');
      const presetUnits = ['sayfa', 'dakika', 'satır', 'saat', 'tekrar', 'km', 'adet'];

      if (goalId) {
        const g = state.goals.find((x) => x.id === goalId);
        if (g) {
          titleEl.textContent = 'Hedefi Düzenle';
          document.getElementById('goal-title').value = g.title;
          document.getElementById('goal-subtitle').value = g.subtitle || '';
          document.getElementById('goal-category').value = g.categoryId;
          document.getElementById('goal-frequency').value = g.frequency;
          document.getElementById('goal-target').value = g.target;
          document.getElementById('goal-initial-total').value = g.totalLogged || 0;
          if (presetUnits.includes(g.unit)) {
            unitSelect.value = g.unit;
            customInput.value = '';
          } else {
            unitSelect.value = '__custom__';
            customInput.value = g.unit;
          }
        }
      } else {
        titleEl.textContent = 'Yeni Hedef Ekle';
        document.getElementById('goal-form').reset();
        document.getElementById('goal-subtitle').value = '';
        document.getElementById('goal-target').value = '30';
        document.getElementById('goal-initial-total').value = '0';
        unitSelect.value = 'sayfa';
        customInput.value = '';
        select.value = '__auto__';
      }

      syncCustomUnitVisibility();
      const modal = document.getElementById('goal-modal');
      modal.classList.remove('hidden');
      modal.classList.add('flex');
    }

    function closeGoalModal() {
      editingGoalId = null;
      const modal = document.getElementById('goal-modal');
      modal.classList.add('hidden');
      modal.classList.remove('flex');
    }

    function openCatModal() {
      const modal = document.getElementById('cat-modal');
      modal.classList.remove('hidden');
      modal.classList.add('flex');
    }

    function closeCatModal() {
      const modal = document.getElementById('cat-modal');
      modal.classList.add('hidden');
      modal.classList.remove('flex');
    }

    function render() {
      syncDailyRolloverIfNeeded();
      const level = getPlayerLevel();
      const rank = getRank(level);
      document.getElementById('header-rank-pill').textContent = `Sv.${level} ${rank.code}`;
      const now = new Date();
      const dd = String(now.getDate()).padStart(2, '0');
      const mm = String(now.getMonth() + 1).padStart(2, '0');
      const yyyy = now.getFullYear();
      const dateEl = document.getElementById('header-date-label');
      if (dateEl) dateEl.textContent = `${dd}.${mm}.${yyyy}`;
      const streakCount = state.globalStreak || 0;
      const streakEl = document.getElementById('header-streak-label');
      if (streakEl) streakEl.textContent = `Seri: ${streakCount}g`;
      const streakPillEl = document.getElementById('header-streak-pill');
      if (streakPillEl) streakPillEl.classList.toggle('streak-lit', streakCount >= 1);
      const curUser = getCurrentUser();
      const displayName = curUser.isGuest || !curUser.username ? 'Misafir' : curUser.username;
      const userEl = document.getElementById('header-user-label');
      if (userEl) userEl.textContent = displayName;
      const titleUserEl = document.getElementById('header-user-title');
      if (titleUserEl) titleUserEl.textContent = displayName;
      const avatarEl = document.getElementById('header-avatar');
      if (avatarEl) avatarEl.textContent = (displayName || 'M').trim().charAt(0).toLocaleUpperCase('tr-TR');
      const headerClassEl = document.getElementById('header-class-label');
      if (headerClassEl) {
        const pClass = computePlayerClass(level, rank, streakCount);
        headerClassEl.textContent = pClass.title;
      }

      document.querySelectorAll('.tab-btn').forEach((btn) => {
        btn.classList.toggle('active', btn.dataset.tab === activeTab);
      });

      const container = document.getElementById('view-container');
      try {
      if (activeTab === 'dashboard') {
        container.innerHTML = renderDashboard();
      } else if (activeTab === 'progress') {
        container.innerHTML = renderProgressView();
        if (progressSubTab === 'analysis') {
          renderArchetypeRadarChart();
        } else {
          renderProgressChart();
        }
      } else if (activeTab === 'quests') {
        container.innerHTML = renderQuests();
      } else if (activeTab === 'categories') {
        activeTab = 'quests';
        questsSubTab = 'categories';
        container.innerHTML = renderQuests();
      } else if (activeTab === 'settings') {
        container.innerHTML = renderSettingsView();
      } else if (activeTab === 'archetype') {
        activeTab = 'progress';
        progressSubTab = 'analysis';
        container.innerHTML = renderProgressView();
        renderArchetypeRadarChart();
      } else if (activeTab === 'log') {
        activeTab = 'dashboard';
        container.innerHTML = renderDashboard();
        renderRadarChart();
      } else if (activeTab === 'simulate') {
        activeTab = 'dashboard';
        container.innerHTML = renderDashboard();
        renderRadarChart();
      }
      } catch (renderErr) {
        console.error('Sekme çizim hatası:', renderErr);
        container.innerHTML = `<div class="panel-card rounded-xl p-6 text-sm text-rose-300">Bu sekme yüklenirken bir hata oluştu: ${escapeHtml(renderErr.message || String(renderErr))}</div>`;
      }

      bindDynamicEvents();
      if (window.lucide) lucide.createIcons();
    }

    function bindDynamicEvents() {
      document.querySelectorAll('[data-tally-range]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const next = btn.dataset.tallyRange;
          if (next && next !== tallyRange) {
            tallyRange = next;
            render();
          }
        });
      });
      document.querySelectorAll('[data-chart-range]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const next = btn.dataset.chartRange;
          if (next && next !== chartRange) {
            chartRange = next;
            render();
          }
        });
      });
      document.querySelectorAll('[data-complete-goal]').forEach((btn) => {
        btn.addEventListener('click', () => completeGoal(btn.dataset.completeGoal, false, btn.dataset.targetDate || null));
      });
      document.querySelectorAll('[data-undo-goal]').forEach((btn) => {
        btn.addEventListener('click', () => undoCompleteGoal(btn.dataset.undoGoal, false, btn.dataset.targetDate || null));
      });
      document.querySelectorAll('[data-complete-all]').forEach((btn) => {
        btn.addEventListener('click', () => completeAllGoals(btn.dataset.targetDate || null));
      });
      document.querySelectorAll('[data-undo-all]').forEach((btn) => {
        btn.addEventListener('click', () => undoAllGoals(btn.dataset.targetDate || null));
      });

      const qDatePicker = document.getElementById('quest-date-picker');
      if (qDatePicker) {
        const enforceMaxDate = (e) => {
          const val = e.target.value;
          const todayKey = getTodayIso();
          if (val && val > todayKey) {
            e.target.value = todayKey;
            questSelectedDate = todayKey;
            showToast('Gelecek tarihe veri girilemez.');
            render();
            return;
          }
          if (e.type === 'change') {
            questSelectedDate = val || todayKey;
            render();
          }
        };
        qDatePicker.addEventListener('input', enforceMaxDate);
        qDatePicker.addEventListener('change', enforceMaxDate);
        qDatePicker.addEventListener('blur', enforceMaxDate);
      }
      const btnPrevDay = document.getElementById('btn-quest-date-prev');
      if (btnPrevDay) {
        btnPrevDay.addEventListener('click', () => {
          const cur = parseIsoDate(questSelectedDate || getTodayIso());
          cur.setDate(cur.getDate() - 1);
          questSelectedDate = formatIsoDate(cur);
          render();
        });
      }
      const btnNextDay = document.getElementById('btn-quest-date-next');
      if (btnNextDay) {
        btnNextDay.addEventListener('click', () => {
          const todayKey = getTodayIso();
          const cur = parseIsoDate(questSelectedDate || todayKey);
          cur.setDate(cur.getDate() + 1);
          const nextKey = formatIsoDate(cur);
          questSelectedDate = nextKey > todayKey ? todayKey : nextKey;
          render();
        });
      }
      const btnToday = document.getElementById('btn-quest-date-today');
      if (btnToday) {
        btnToday.addEventListener('click', () => {
          questSelectedDate = getTodayIso();
          render();
        });
      }
      const btnTodayBanner = document.getElementById('btn-quest-date-today-banner');
      if (btnTodayBanner) {
        btnTodayBanner.addEventListener('click', () => {
          questSelectedDate = getTodayIso();
          render();
        });
      }
      // İlerlemem alt sekme geçişi (Çetele & Grafik / Kişilik Analizi & Radar)
      document.querySelectorAll('[data-progress-subtab]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const next = btn.dataset.progressSubtab;
          if (next && next !== progressSubTab) {
            progressSubTab = next;
            render();
          }
        });
      });

      // Ayarlar: Tema seçimi ve hesap yönetimi
      document.querySelectorAll('[data-set-theme]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const mode = btn.dataset.setTheme;
          if (mode === 'dark' || mode === 'light') {
            applyTheme(mode);
            render();
          }
        });
      });
      const settingsAuthBtn = document.getElementById('btn-settings-open-auth');
      if (settingsAuthBtn) {
        settingsAuthBtn.addEventListener('click', openAuthModal);
      }

      // Hedefler / Kategoriler alt sekme geçişi
      document.querySelectorAll('[data-quests-subtab]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const next = btn.dataset.questsSubtab;
          if (next && next !== questsSubTab) {
            questsSubTab = next;
            render();
          }
        });
      });

      // Kategori kartlarında bağlı hedefleri aç/kapat
      document.querySelectorAll('[data-toggle-cat-goals]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const cid = btn.dataset.toggleCatGoals;
          if (expandedCategoryIds.has(cid)) expandedCategoryIds.delete(cid);
          else expandedCategoryIds.add(cid);
          render();
        });
      });

      // Basılı tutup sürükle-bırak (Floating ghost + placeholder: bırakana kadar kesintisiz çalışır)
      document.querySelectorAll('[data-sortable-goals]').forEach((sortList) => {
        sortList.querySelectorAll('[data-goal-drag-handle]').forEach((handle) => {
          handle.addEventListener('pointerdown', (e) => {
            if (e.button !== 0 && e.pointerType === 'mouse') return;
            e.preventDefault();
            const activeRow = handle.closest('[data-goal-drag]');
            if (!activeRow) return;

            const rect = activeRow.getBoundingClientRect();
            const offsetY = e.clientY - rect.top;

            const placeholder = document.createElement('div');
            placeholder.className = 'goal-drag-placeholder';
            placeholder.style.height = `${rect.height}px`;

            const ghost = activeRow.cloneNode(true);
            ghost.classList.add('goal-drag-ghost');
            ghost.style.width = `${rect.width}px`;
            ghost.style.left = `${rect.left}px`;
            ghost.style.top = `${rect.top}px`;

            sortList.insertBefore(placeholder, activeRow);
            activeRow.style.display = 'none';
            document.body.appendChild(ghost);
            document.body.style.userSelect = 'none';

            const onMove = (ev) => {
              ghost.style.top = `${ev.clientY - offsetY}px`;
              const pointerY = ev.clientY;
              const siblings = Array.from(sortList.querySelectorAll('[data-goal-drag]')).filter((el) => el !== activeRow);
              let inserted = false;
              for (const sib of siblings) {
                const sRect = sib.getBoundingClientRect();
                if (pointerY < sRect.top + sRect.height / 2) {
                  sortList.insertBefore(placeholder, sib);
                  inserted = true;
                  break;
                }
              }
              if (!inserted) {
                sortList.appendChild(placeholder);
              }
            };

            const onUp = () => {
              document.removeEventListener('pointermove', onMove);
              document.removeEventListener('pointerup', onUp);
              document.removeEventListener('pointercancel', onUp);
              document.body.style.userSelect = '';

              sortList.insertBefore(activeRow, placeholder);
              activeRow.style.display = '';
              placeholder.remove();
              ghost.remove();

              const orderedIds = Array.from(sortList.querySelectorAll('[data-goal-drag]')).map((el) => el.dataset.goalDrag);
              if (orderedIds.length > 1) {
                const filteredSet = new Set(orderedIds);
                const orderedGoals = orderedIds.map((id) => state.goals.find((g) => g.id === id)).filter(Boolean);
                let ptr = 0;
                state.goals = state.goals.map((g) => (filteredSet.has(g.id) ? orderedGoals[ptr++] : g));
                saveState();
              }
              render();
            };

            document.addEventListener('pointermove', onMove);
            document.addEventListener('pointerup', onUp);
            document.addEventListener('pointercancel', onUp);
          });
        });
      });
      document.querySelectorAll('[data-sim-skip]').forEach((btn) => {
        btn.addEventListener('click', () => advanceDays(Number(btn.dataset.simSkip)));
      });
      const simResetBtn = document.getElementById('btn-sim-reset');
      if (simResetBtn) simResetBtn.addEventListener('click', resetSimulation);
      const simSelectAll = document.getElementById('btn-sim-select-all');
      if (simSelectAll) simSelectAll.addEventListener('click', () => {
        state.goals.forEach((g) => { simSelectedGoals[g.id] = true; });
        render();
      });
      const simClearAll = document.getElementById('btn-sim-clear-all');
      if (simClearAll) simClearAll.addEventListener('click', () => {
        simSelectedGoals = {};
        simGoalInputs = {};
        render();
      });
      document.querySelectorAll('[data-sim-check]').forEach((chk) => {
        chk.addEventListener('change', (e) => {
          simSelectedGoals[chk.dataset.simCheck] = e.target.checked;
        });
      });
      document.querySelectorAll('[data-sim-goal-input]').forEach((inp) => {
        inp.addEventListener('input', (e) => {
          const id = inp.dataset.simGoalInput;
          const v = Number(e.target.value);
          if (v > 0) {
            simGoalInputs[id] = v;
            simSelectedGoals[id] = true;
          } else {
            delete simGoalInputs[id];
          }
        });
      });
      document.querySelectorAll('[data-progress-goal]').forEach((btn) => {
        btn.addEventListener('click', () => logGoalProgress(btn.dataset.progressGoal, Number(btn.dataset.step)));
      });
      document.querySelectorAll('[data-custom-input]').forEach((inp) => {
        inp.addEventListener('keydown', (e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            const id = inp.dataset.customInput;
            const raw = inp.value.trim();
            if (raw === '' || isNaN(Number(raw)) || Number(raw) < 0) {
              showToast('Lütfen 0 veya pozitif bir miktar gir.');
              return;
            }
            const goal = state.goals.find((g) => g.id === id);
            if (!goal) return;
            const dKey = inp.dataset.targetDate || getTodayIso();
            const isToday = dKey === getTodayIso();
            const targetVal = Math.round(Number(raw) * 10) / 10;
            const currentVal = isToday ? Number(goal.progress || 0) : getGoalProgressOnDate(goal, dKey);
            const delta = Math.round((targetVal - currentVal) * 10) / 10;
            if (delta === 0) {
              inp.value = '';
              return;
            }
            logGoalProgress(id, delta, dKey);
          }
        });
      });
      document.querySelectorAll('[data-edit-goal]').forEach((btn) => {
        btn.addEventListener('click', () => openGoalModal(btn.dataset.editGoal));
      });
      document.querySelectorAll('[data-delete-goal]').forEach((btn) => {
        btn.addEventListener('click', () => deleteGoal(btn.dataset.deleteGoal));
      });
      document.querySelectorAll('[data-delete-cat]').forEach((btn) => {
        btn.addEventListener('click', () => deleteCategory(btn.dataset.deleteCat));
      });
      document.querySelectorAll('[data-goto-tab]').forEach((btn) => {
        btn.addEventListener('click', () => {
          activeTab = btn.dataset.gotoTab;
          render();
        });
      });

      const openCatBtn = document.getElementById('btn-open-cat-modal');
      if (openCatBtn) openCatBtn.addEventListener('click', openCatModal);

      const emptyAddCat = document.getElementById('btn-empty-add-cat');
      if (emptyAddCat) emptyAddCat.addEventListener('click', openCatModal);

      const questsAddGoal = document.getElementById('btn-quests-add-goal');
      if (questsAddGoal) questsAddGoal.addEventListener('click', () => openGoalModal(null));

      const emptyAddGoal = document.getElementById('btn-empty-add-goal');
      if (emptyAddGoal) emptyAddGoal.addEventListener('click', () => openGoalModal(null));

      const freqFilter = document.getElementById('filter-quest-freq');
      if (freqFilter) freqFilter.addEventListener('change', (e) => { questFilter = e.target.value; render(); });

      const catFilter = document.getElementById('filter-quest-cat');
      if (catFilter) catFilter.addEventListener('change', (e) => { questCategoryFilter = e.target.value; render(); });

      const exportBtn = document.getElementById('btn-export-json');
      if (exportBtn) {
        exportBtn.addEventListener('click', () => {
          const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = `gelisim-paneli-gun-${state.simDay}.json`;
          a.click();
          URL.revokeObjectURL(url);
          showToast('Yedek dosyası indirildi.');
        });
      }

      const importBtn = document.getElementById('btn-import-json');
      if (importBtn) {
        importBtn.addEventListener('click', () => document.getElementById('import-file-input').click());
      }

      const resetBtn = document.getElementById('btn-reset-demo');
      if (resetBtn) {
        resetBtn.addEventListener('click', () => {
          state = defaultState();
          saveState();
          showToast('Veriler başlangıç durumuna sıfırlandı.');
          render();
        });
      }
    }

    document.querySelectorAll('.tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeTab = btn.dataset.tab;
        render();
      });
    });

    const btnOpenGoalModal = document.getElementById('btn-open-goal-modal'); if (btnOpenGoalModal) btnOpenGoalModal.addEventListener('click', () => openGoalModal(null));
    document.getElementById('goal-unit').addEventListener('change', syncCustomUnitVisibility);
    document.getElementById('goal-title').addEventListener('input', (e) => {
      const hint = document.getElementById('goal-auto-hint');
      const select = document.getElementById('goal-category');
      if (!hint || !select) return;
      const val = e.target.value.trim();
      if (!val || select.value !== '__auto__') {
        hint.classList.add('hidden');
        return;
      }
      const matchedName = detectCategoryName(val);
      const exists = state.categories.some((c) => c.name.toLocaleLowerCase('tr-TR') === matchedName.toLocaleLowerCase('tr-TR'));
      hint.textContent = exists
        ? `Otomatik eşleşen kategori: ${matchedName}`
        : `Otomatik oluşturulacak yeni kategori: ${matchedName}`;
      hint.classList.remove('hidden');
    });
    document.getElementById('goal-category').addEventListener('change', (e) => {
      const hint = document.getElementById('goal-auto-hint');
      const newCatWrap = document.getElementById('goal-new-cat-wrap');
      if (newCatWrap) {
        if (e.target.value === '__new_cat__') {
          newCatWrap.classList.remove('hidden');
        } else {
          newCatWrap.classList.add('hidden');
        }
      }
      if (!hint) return;
      if (e.target.value !== '__auto__') {
        hint.classList.add('hidden');
      } else {
        const val = document.getElementById('goal-title').value.trim();
        const matched = val ? autoDetectCategory(val) : null;
        if (matched) {
          hint.textContent = `Otomatik eşleşen kategori: ${matched.name}`;
          hint.classList.remove('hidden');
        }
      }
    });
    document.getElementById('btn-close-goal-modal').addEventListener('click', closeGoalModal);
    document.getElementById('btn-cancel-goal').addEventListener('click', closeGoalModal);

    document.getElementById('btn-close-cat-modal').addEventListener('click', closeCatModal);
    document.getElementById('btn-cancel-cat').addEventListener('click', closeCatModal);

    document.getElementById('goal-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const title = document.getElementById('goal-title').value.trim();
      const subtitle = document.getElementById('goal-subtitle').value.trim();
      if (!title) {
        showToast('Lütfen bir hedef adı gir.');
        return;
      }
      const rawCategoryId = document.getElementById('goal-category').value;
      let detectedCat = null;
      if (rawCategoryId === '__new_cat__') {
        const newName = (document.getElementById('goal-new-cat-name').value || '').trim();
        if (!newName) {
          showToast('Lütfen yeni kategori adını yaz.');
          return;
        }
        detectedCat = state.categories.find((c) => c.name.toLocaleLowerCase('tr-TR') === newName.toLocaleLowerCase('tr-TR'));
        if (!detectedCat) {
          detectedCat = {
            id: uid('cat'),
            name: newName,
            power: 10,
            peakPower: 10,
            lastCompletedDay: state.simDay,
            decayRate: 3.0,
            streak: 0,
            completedCount: 0,
          };
          state.categories.push(detectedCat);
          addLog(`Yeni kategori köşesi eklendi: ${detectedCat.name}.`, 'gain');
        }
      } else if (rawCategoryId.startsWith('__preset_cat__:')) {
        const presetName = rawCategoryId.split(':')[1] || 'Teknoloji';
        detectedCat = state.categories.find((c) => c.name.toLocaleLowerCase('tr-TR') === presetName.toLocaleLowerCase('tr-TR'));
        if (!detectedCat) {
          detectedCat = {
            id: uid('cat'),
            name: presetName,
            power: 10,
            peakPower: 10,
            lastCompletedDay: state.simDay,
            decayRate: 1.2,
            streak: 0,
            completedCount: 0,
          };
          state.categories.push(detectedCat);
          addLog(`Yeni kategori köşesi eklendi: ${detectedCat.name}.`, 'gain');
        }
      } else {
        detectedCat = rawCategoryId === '__auto__' ? autoDetectCategory(title) : getCategory(rawCategoryId);
      }
      if (!detectedCat) {
        const fallbackName = detectCategoryName(title);
        detectedCat = state.categories.find((c) => c.name.toLocaleLowerCase('tr-TR') === fallbackName.toLocaleLowerCase('tr-TR'));
        if (!detectedCat) {
          detectedCat = {
            id: uid('cat'),
            name: fallbackName,
            power: 10,
            peakPower: 10,
            lastCompletedDay: state.simDay,
            decayRate: 1.2,
            streak: 0,
            completedCount: 0,
          };
          state.categories.push(detectedCat);
          addLog(`Yeni kategori otomatik oluşturuldu: ${detectedCat.name}.`, 'info');
        }
      }
      const categoryId = detectedCat.id;
      const frequency = document.getElementById('goal-frequency').value;
      const target = Math.max(1, Number(document.getElementById('goal-target').value) || 1);
      const rawUnit = document.getElementById('goal-unit').value;
      const customUnit = document.getElementById('goal-custom-unit').value.trim();
      const unit = rawUnit === '__custom__' ? (customUnit || 'adet') : rawUnit;
      const initialTotal = Math.max(0, Number(document.getElementById('goal-initial-total').value) || 0);
      const powerGain = frequency === 'weekly' ? 3.5 : 1.2;

      if (editingGoalId) {
        const g = state.goals.find((x) => x.id === editingGoalId);
        if (g) {
          const oldCatId = g.categoryId;
          const targetIncreased = target > (g.target || 0);
          g.title = title;
          g.subtitle = subtitle;
          g.categoryId = categoryId;
          g.frequency = frequency;
          g.target = target;
          if (targetIncreased) {
            g.targetChangedOnDay = state.simDay;
            const targetCat = getCategory(categoryId);
            if (targetCat) {
              targetCat.lastTargetIncreaseDay = state.simDay;
              targetCat.maxDaysSameTarget = 0;
            }
          }
          g.unit = unit;
          g.totalLogged = initialTotal;
          g.powerGain = powerGain;
          if (oldCatId && oldCatId !== categoryId) {
            cleanupEmptyCategory(oldCatId);
          }
          addLog(`Hedef güncellendi: "${title}" (${target} ${unit}).`, 'info');
          showToast(`Hedef güncellendi: ${title}`);
        }
      } else {
        state.goals.unshift({
          id: uid('goal'),
          title,
          subtitle,
          categoryId,
          frequency,
          unit,
          target,
          progress: 0,
          totalLogged: initialTotal,
          powerGain,
          completedOnDay: null,
          targetChangedOnDay: state.simDay,
        });
        const cat = getCategory(categoryId);
        addLog(`Yeni hedef eklendi: "${title}" (${cat ? cat.name : 'Genel'}, hedef ${target} ${unit}, başlangıç toplamı ${initialTotal} ${unit}).`, 'info');
        showToast(`Yeni hedef eklendi: ${title}`);
      }

      e.target.reset();
      document.getElementById('goal-initial-total').value = '0';
      document.getElementById('goal-target').value = '30';
      closeGoalModal();
      saveState();
      render();
    });

    document.getElementById('cat-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const name = document.getElementById('cat-name').value.trim();
      const power = Math.min(100, Math.max(5, Number(document.getElementById('cat-power').value) || 35));
      const decayRate = 3.0;
      if (!name) return;

      state.categories.push({
        id: uid('cat'),
        name,
        power,
        peakPower: power,
        lastCompletedDay: state.simDay,
        decayRate,
        streak: 0,
        completedCount: 0,
      });
      addLog(`Yeni kategori eklendi: ${name} (${power}/100).`, 'gain');
      showToast(`Yeni kategori eklendi: ${name}`);
      e.target.reset();
      document.getElementById('cat-power').value = '35';
      closeCatModal();
      saveState();
      render();
    });

    document.getElementById('import-file-input').addEventListener('change', (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const imported = normalizeState(JSON.parse(reader.result));
          state = imported;
          saveState();
          showToast('Yedek dosyası yüklendi.');
          render();
        } catch (err) {
          showToast('JSON dosyası okunamadı.');
        }
      };
      reader.readAsText(file);
      e.target.value = '';
    });


    function openAuthModal() {
      const delBox = document.getElementById('auth-delete-confirm-box');
      const delCheck = document.getElementById('auth-delete-checkbox');
      const delBtn = document.getElementById('btn-auth-delete-confirm');
      const delErr = document.getElementById('auth-delete-error');
      if (delBox) delBox.classList.add('hidden');
      if (delCheck) delCheck.checked = false;
      if (delBtn) delBtn.disabled = true;
      if (delErr) { delErr.textContent = ''; delErr.classList.add('hidden'); }
      const user = getCurrentUser();
      const signedInPanel = document.getElementById('auth-signed-in-panel');
      const formsPanel = document.getElementById('auth-forms-panel');
      const errEl = document.getElementById('auth-error');
      if (errEl) errEl.classList.add('hidden');

      if (!user.isGuest && user.username) {
        signedInPanel.classList.remove('hidden');
        formsPanel.classList.add('hidden');
        document.getElementById('auth-current-name').textContent = user.username;
        document.getElementById('auth-sync-note').textContent = FIREBASE_CONFIG
          ? 'Hesabın bulut eşitlemesine bağlı.'
          : 'Bu tarayıcıda bu hesaba özel ayrı kayıt tutuluyor. Çoklu cihaz bulut eşitlemesi için FIREBASE_CONFIG bağlanabilir.';
      } else {
        signedInPanel.classList.add('hidden');
        formsPanel.classList.remove('hidden');
        setAuthMode('login');
      }

      const modal = document.getElementById('auth-modal');
      modal.classList.remove('hidden');
      modal.classList.add('flex');
      if (window.lucide) lucide.createIcons();
    }

    function closeAuthModal() {
      const modal = document.getElementById('auth-modal');
      modal.classList.add('hidden');
      modal.classList.remove('flex');
    }

    function setAuthMode(mode) {
      authMode = mode;
      const loginTab = document.getElementById('auth-tab-login');
      const regTab = document.getElementById('auth-tab-register');
      const submitBtn = document.getElementById('auth-submit-btn');
      const errEl = document.getElementById('auth-error');
      const confirmWrap = document.getElementById('auth-confirm-wrap');
      const confirmInput = document.getElementById('auth-password-confirm');
      if (errEl) errEl.classList.add('hidden');
      if (mode === 'register') {
        loginTab.classList.remove('active');
        regTab.classList.add('active');
        submitBtn.textContent = 'Hesap Oluştur ve Başla';
        if (confirmWrap) confirmWrap.classList.remove('hidden');
        if (confirmInput) confirmInput.required = true;
      } else {
        regTab.classList.remove('active');
        loginTab.classList.add('active');
        submitBtn.textContent = 'Giriş Yap';
        if (confirmWrap) confirmWrap.classList.add('hidden');
        if (confirmInput) {
          confirmInput.required = false;
          confirmInput.value = '';
        }
      }
    }

    const btnOpenAuth = document.getElementById('btn-open-auth-modal'); if (btnOpenAuth) btnOpenAuth.addEventListener('click', openAuthModal);
    document.getElementById('btn-close-auth-modal').addEventListener('click', closeAuthModal);
    document.getElementById('auth-tab-login').addEventListener('click', () => setAuthMode('login'));
    document.getElementById('auth-tab-register').addEventListener('click', () => setAuthMode('register'));

    document.getElementById('btn-auth-guest').addEventListener('click', () => {
      setCurrentUser({ username: null, isGuest: true });
      simBackup = null;
      state = loadState();
      closeAuthModal();
      showToast('Misafir modunda devam ediliyor (bu cihazda saklanır).');
      render();
    });

    document.getElementById('btn-auth-logout').addEventListener('click', async () => {
      if (fbAuth && fbAuth.currentUser) {
        try { await fbAuth.signOut(); } catch (e) {}
      }
      setCurrentUser({ username: null, isGuest: true });
      simBackup = null;
      state = loadState();
      closeAuthModal();
      showToast('Çıkış yapıldı. Misafir moduna dönüldü.');
      render();
    });

    document.getElementById('auth-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const usernameRaw = document.getElementById('auth-username').value.trim();
      const usernameKey = usernameRaw.toLocaleLowerCase('tr-TR');
      const usernameSlug = usernameToSlug(usernameRaw);
      const password = document.getElementById('auth-password').value;
      const errEl = document.getElementById('auth-error');
      errEl.classList.add('hidden');

      if (!usernameRaw) {
        errEl.textContent = 'Lütfen bir kullanıcı adı gir.';
        errEl.classList.remove('hidden');
        return;
      }

      if (authMode === 'register') {
        const passwordConfirm = document.getElementById('auth-password-confirm').value;
        if (password !== passwordConfirm) {
          errEl.textContent = 'Şifreler eşleşmiyor. Lütfen aynı şifreyi iki kez gir.';
          errEl.classList.remove('hidden');
          return;
        }
        if (fbAuth && fbDb) {
          try {
            const unameRef = fbDb.collection('usernames').doc(usernameSlug);
            const unameSnap = await unameRef.get();
            if (unameSnap.exists) {
              errEl.textContent = 'Bu kullanıcı adı zaten alınmış. Farklı bir kullanıcı adı seç.';
              errEl.classList.remove('hidden');
              return;
            }
            const cred = await fbAuth.createUserWithEmailAndPassword(usernameToEmail(usernameRaw), password);
            const uid = cred.user.uid;
            await unameRef.set({ uid, displayName: usernameRaw, createdAt: Date.now() });

            const localMig = findLocalMigrationData(usernameKey);
            const initialState = localMig ? localMig : defaultState();
            await pushStateToCloudImmediate(uid, usernameRaw, initialState);

            setCurrentUser({ username: usernameRaw, uid, isGuest: false });
            simBackup = null;
            state = initialState;
            localStorage.setItem(getActiveStorageKey(), JSON.stringify(state));
            e.target.reset();
            closeAuthModal();
            showToast(localMig
              ? `Hoş geldin, ${usernameRaw}! Bu cihazdaki verilerin buluta aktarıldı.`
              : `Hoş geldin, ${usernameRaw}! Bulut hesabın oluşturuldu.`);
            render();
            return;
          } catch (err) {
            errEl.textContent = err && err.code === 'auth/email-already-in-use'
              ? 'Bu kullanıcı adı zaten alınmış.'
              : err && err.code === 'auth/weak-password'
                ? 'Şifre en az 6 karakter olmalı.'
                : 'Kayıt sırasında bir hata oluştu. Tekrar dene.';
            errEl.classList.remove('hidden');
            return;
          }
        }

        const accounts = loadAccounts();
        if (accounts[usernameKey]) {
          errEl.textContent = 'Bu kullanıcı adı zaten kayıtlı.';
          errEl.classList.remove('hidden');
          return;
        }
        accounts[usernameKey] = { displayName: usernameRaw, hash: hashPassword(password) };
        saveAccounts(accounts);
        setCurrentUser({ username: usernameRaw, isGuest: false });
        simBackup = null;
        state = loadState();
        e.target.reset();
        closeAuthModal();
        showToast(`Hoş geldin, ${usernameRaw}! Hesabın oluşturuldu.`);
        render();
      } else {
        if (fbAuth && fbDb) {
          try {
            const cred = await fbAuth.signInWithEmailAndPassword(usernameToEmail(usernameRaw), password);
            const uid = cred.user.uid;
            const userSnap = await fbDb.collection('users').doc(uid).get();
            let displayName = usernameRaw;
            let loadedState = null;

            if (userSnap.exists && userSnap.data() && userSnap.data().state) {
              displayName = userSnap.data().displayName || usernameRaw;
              loadedState = normalizeState(userSnap.data().state);
            } else {
              const localMig = findLocalMigrationData(usernameKey);
              loadedState = localMig ? localMig : defaultState();
              await pushStateToCloudImmediate(uid, displayName, loadedState);
            }

            setCurrentUser({ username: displayName, uid, isGuest: false });
            simBackup = null;
            state = loadedState;
            localStorage.setItem(getActiveStorageKey(), JSON.stringify(state));
            e.target.reset();
            closeAuthModal();
            showToast(`Tekrar hoş geldin, ${displayName}! Verilerin eşitlendi.`);
            render();
            return;
          } catch (err) {
            errEl.textContent = 'Kullanıcı adı veya şifre hatalı.';
            errEl.classList.remove('hidden');
            return;
          }
        }

        const accounts = loadAccounts();
        const acc = accounts[usernameKey];
        if (!acc || acc.hash !== hashPassword(password)) {
          errEl.textContent = 'Kullanıcı adı veya şifre hatalı.';
          errEl.classList.remove('hidden');
          return;
        }
        setCurrentUser({ username: acc.displayName || usernameRaw, isGuest: false });
        simBackup = null;
        state = loadState();
        e.target.reset();
        closeAuthModal();
        showToast(`Tekrar hoş geldin, ${acc.displayName || usernameRaw}!`);
        render();
      }
    });

    const themeToggleBtn = document.getElementById('btn-theme-toggle');
    if (themeToggleBtn) themeToggleBtn.addEventListener('click', () => {
      const next = document.documentElement.classList.contains('light') ? 'dark' : 'light';
      applyTheme(next);
      render();
    });

    applyTheme(getTheme());
    // Delete account handlers (local + Firebase cloud)
    const delToggleBtn = document.getElementById('btn-auth-delete-toggle');
    const delConfirmBox = document.getElementById('auth-delete-confirm-box');
    const delCheckbox = document.getElementById('auth-delete-checkbox');
    const delCancelBtn = document.getElementById('btn-auth-delete-cancel');
    const delConfirmBtn = document.getElementById('btn-auth-delete-confirm');
    const delErrorEl = document.getElementById('auth-delete-error');

    if (delToggleBtn && delConfirmBox) {
      delToggleBtn.addEventListener('click', () => {
        delConfirmBox.classList.toggle('hidden');
        if (delErrorEl) delErrorEl.classList.add('hidden');
      });
    }
    if (delCancelBtn && delConfirmBox && delCheckbox && delConfirmBtn) {
      delCancelBtn.addEventListener('click', () => {
        delConfirmBox.classList.add('hidden');
        delCheckbox.checked = false;
        delConfirmBtn.disabled = true;
        if (delErrorEl) delErrorEl.classList.add('hidden');
      });
    }
    if (delCheckbox && delConfirmBtn) {
      delCheckbox.addEventListener('change', () => {
        delConfirmBtn.disabled = !delCheckbox.checked;
      });
    }
    if (delConfirmBtn && delCheckbox) {
      delConfirmBtn.addEventListener('click', async () => {
        if (!delCheckbox.checked) return;
        const cur = getCurrentUser();
        if (cur.isGuest || !cur.username) return;
        const usernameKey = cur.username.toLocaleLowerCase('tr-TR');
        const usernameSlug = usernameToSlug(cur.username);

        if (fbAuth && fbDb && fbAuth.currentUser) {
          try {
            const uid = fbAuth.currentUser.uid;
            await fbDb.collection('users').doc(uid).delete().catch(() => {});
            await fbDb.collection('usernames').doc(usernameSlug).delete().catch(() => {});
            await fbAuth.currentUser.delete();
          } catch (err) {
            if (delErrorEl) {
              delErrorEl.textContent = err && err.code === 'auth/requires-recent-login'
                ? 'Güvenlik için önce çıkış yapıp tekrar giriş yaptıktan sonra hesabını silebilirsin.'
                : 'Hesap silinirken bir hata oluştu. Tekrar dene.';
              delErrorEl.classList.remove('hidden');
            }
            return;
          }
        }

        // Remove local account & user data
        const accounts = loadAccounts();
        if (accounts[usernameKey]) {
          delete accounts[usernameKey];
          saveAccounts(accounts);
        }
        try {
          localStorage.removeItem(`${STORAGE_KEY}_user_${usernameKey}`);
        } catch (e) {}

        setCurrentUser({ username: null, isGuest: true });
        simBackup = null;
        state = loadState();
        closeAuthModal();
        showToast('Hesabın ve tüm verilerin kalıcı olarak silindi.');
        render();
      });
    }

    const delConfirmCancelBtn = document.getElementById('btn-del-confirm-cancel');
    const delConfirmOkBtn = document.getElementById('btn-del-confirm-ok');
    if (delConfirmCancelBtn) delConfirmCancelBtn.addEventListener('click', closeDeleteConfirm);
    if (delConfirmOkBtn) {
      delConfirmOkBtn.addEventListener('click', () => {
        const fn = pendingDeleteAction;
        closeDeleteConfirm();
        if (typeof fn === 'function') fn();
      });
    }

    initFirebase();
    render();
