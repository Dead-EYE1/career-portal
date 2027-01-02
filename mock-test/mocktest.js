// ── Firebase Imports ───────────────────────────────
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAnalytics } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-analytics.js";
import { getFirestore, collection, getDocs, doc, getDoc, setDoc, query, orderBy, where, serverTimestamp, addDoc, getCountFromServer } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { getAuth, signInWithPopup, signInWithCredential, GoogleAuthProvider, onAuthStateChanged, signOut, createUserWithEmailAndPassword, signInWithEmailAndPassword, updateProfile } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import * as offlineStore from "./offline-store.js";
import * as nativeBridge from "./native-bridge.js";

// ── Firebase Config ─────────────────────────────────
const firebaseConfig = {
  apiKey: "AIzaSyAh1dbSY0lLbYAZSzfPPpTlru3OmeZ3p_E",
  authDomain: "newjobupdates-c234a.firebaseapp.com",
  projectId: "newjobupdates-c234a",
  storageBucket: "newjobupdates-c234a.firebasestorage.app",
  messagingSenderId: "275056131922",
  appId: "1:275056131922:web:2b44bb31cf42e3897c448b",
  measurementId: "G-GTE4WECN4D"
};

const app = initializeApp(firebaseConfig);
let analytics = null;
try {
  analytics = getAnalytics(app);
} catch (e) {
  console.warn('Analytics skipped:', e?.message || e);
}
const db = getFirestore(app);
const auth = getAuth(app);
const googleProvider = new GoogleAuthProvider();

// ── Global Loader State ──────────────────────────────
let lastAction = null;
let lastActionArgs = [];

window.showGlobalLoader = function (message, actionFunc, ...args) {
  const loader = document.getElementById('global-loader');
  document.getElementById('loader-content').classList.remove('hidden');
  document.getElementById('loader-error').classList.add('hidden');
  document.getElementById('global-loader-text').textContent = message || 'Loading Mock Tests...';
  loader.classList.remove('hidden');
  lastAction = actionFunc;
  lastActionArgs = args;
};

window.hideGlobalLoader = function () {
  document.getElementById('global-loader').classList.add('hidden');
};

window.showGlobalError = function (message) {
  document.getElementById('loader-content').classList.add('hidden');
  document.getElementById('loader-error').classList.remove('hidden');
  document.getElementById('global-error-text').textContent = message || 'Failed to load. Please check your connection.';
};

window.retryLastAction = function () {
  if (lastAction) {
    lastAction(...lastActionArgs);
  }
};

// ── Lazy MathJax Loader ──────────────────────────────
let _mathJaxPromise = null;
function ensureMathJax() {
  if (_mathJaxPromise) return _mathJaxPromise;
  if (window.MathJax && window.MathJax.typesetPromise) {
    _mathJaxPromise = Promise.resolve();
    return _mathJaxPromise;
  }
  const localSrc = window.__MOCKOLA_LOCAL_MATHJAX__ || '';
  if (!localSrc && !nativeBridge.isNetworkOnline()) {
    return Promise.resolve();
  }
  _mathJaxPromise = new Promise((resolve) => {
    window.MathJax = {
      tex: {
        inlineMath: [['$', '$'], ['\\(', '\\)']],
        displayMath: [['$$', '$$'], ['\\[', '\\]']]
      },
      startup: { ready: () => { window.MathJax.startup.defaultReady(); resolve(); } }
    };
    const s = document.createElement('script');
    s.id = 'MathJax-script';
    s.src = localSrc || 'https://cdn.jsdelivr.net/npm/mathjax@3/es5/tex-mml-chtml.js';
    s.async = true;
    s.onerror = () => {
      _mathJaxPromise = null;
      resolve();
    };
    document.head.appendChild(s);
  });
  return _mathJaxPromise;
}

// ── Auth State & Offline Access ──────────────────────
let currentUser = null; // { uid, displayName, email, photoURL }
let offlineGuestSession = false;
const CACHED_USER_KEY = 'mockola_cached_user';

function readCachedUserProfile() {
  try {
    const raw = localStorage.getItem(CACHED_USER_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch (e) {
    return null;
  }
}

function writeCachedUserProfile(userObj) {
  try {
    if (userObj) {
      localStorage.setItem(CACHED_USER_KEY, JSON.stringify(userObj));
    } else {
      localStorage.removeItem(CACHED_USER_KEY);
    }
  } catch (e) { }
}

// ── Auth DOM Refs ────────────────────────────────────
const headerLoginBtn = document.getElementById('header-login-btn');
const profileWrapper = document.getElementById('profile-wrapper');
const profileTrigger = document.getElementById('profile-trigger');
const profileDropdown = document.getElementById('profile-dropdown');
const dropdownAvatar = document.getElementById('dropdown-avatar');
const dropdownName = document.getElementById('dropdown-name');
const dropdownLogout = document.getElementById('dropdown-logout');
const resultLogoutBtn = document.getElementById('result-logout-btn');
const loginModal = document.getElementById('login-modal');
const modalLoginBtn = document.getElementById('modal-login-btn');
const modalCloseBtn = document.getElementById('modal-close-btn');

// Pending result data / pending gated test launch after login
let pendingResultData = null;
let pendingAuthAction = null;
let loginModalRequiredForTest = false;
let authReadyResolved = false;
let resolveAuthReady = null;
const authReadyPromise = new Promise((resolve) => {
  resolveAuthReady = resolve;
});

function waitForAuthReady() {
  return authReadyResolved ? Promise.resolve() : authReadyPromise;
}

// Fallback avatar SVG data URI — solid purple bg with white user icon
const FALLBACK_AVATAR = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'%3E%3Cdefs%3E%3ClinearGradient id='g' x1='0' y1='0' x2='1' y2='1'%3E%3Cstop offset='0%25' stop-color='%237f5af0'/%3E%3Cstop offset='100%25' stop-color='%236c3ce0'/%3E%3C/linearGradient%3E%3C/defs%3E%3Ccircle cx='50' cy='50' r='50' fill='url(%23g)'/%3E%3Ccircle cx='50' cy='38' r='14' fill='white'/%3E%3Cpath d='M24 82a26 26 0 0 1 52 0' fill='white'/%3E%3C/svg%3E";

// ── Listen for Auth State Changes ────────────────────
onAuthStateChanged(auth, (user) => {
  if (user) {
    offlineGuestSession = false;
    currentUser = {
      uid: user.uid,
      displayName: user.displayName || user.phoneNumber || 'User',
      email: user.email || user.phoneNumber || '',
      photoURL: user.photoURL || ''
    };
    writeCachedUserProfile(currentUser);
    const avatarSrc = currentUser.photoURL || FALLBACK_AVATAR;

    // Update header UI: hide login btn, show profile avatar
    if (headerLoginBtn) headerLoginBtn.classList.add('hidden');
    if (profileWrapper) profileWrapper.classList.remove('hidden');
    if (profileTrigger) {
      profileTrigger.src = avatarSrc;
      profileTrigger.onerror = () => { profileTrigger.src = FALLBACK_AVATAR; };
    }
    if (dropdownAvatar) {
      dropdownAvatar.src = avatarSrc;
      dropdownAvatar.onerror = () => { dropdownAvatar.src = FALLBACK_AVATAR; };
    }
    if (dropdownName) dropdownName.textContent = currentUser.displayName;
    if (resultLogoutBtn) resultLogoutBtn.classList.remove('hidden');

    if (!authReadyResolved) {
      authReadyResolved = true;
      resolveAuthReady();
    }

    // If we just logged in via the modal, dismiss it and resume pending action or save result
    if (loginModal && !loginModal.classList.contains('hidden')) {
      loginModal.classList.add('hidden');
    }
    loginModalRequiredForTest = false;
    if (pendingAuthAction) {
      const resumeFn = pendingAuthAction;
      pendingAuthAction = null;
      resumeFn();
    } else if (pendingResultData) {
      saveResultToFirestore(pendingResultData);
      pendingResultData = null;
    }

    // Sync any offline test results queued while offline
    if (nativeBridge.isNetworkOnline()) {
      syncPendingOfflineData(false);
    }
  } else {
    const hadUser = Boolean(currentUser);
    currentUser = null;
    pendingResultData = null;
    // Update header UI: show login btn, hide profile avatar
    if (headerLoginBtn) headerLoginBtn.classList.remove('hidden');
    if (profileWrapper) profileWrapper.classList.add('hidden');
    if (profileDropdown) profileDropdown.classList.remove('open');
    if (resultLogoutBtn) resultLogoutBtn.classList.add('hidden');

    const wasViewingProtectedScreen = Boolean(
      (instructionsScreen && !instructionsScreen.classList.contains('hidden')) ||
      (quizScreen && !quizScreen.classList.contains('hidden')) ||
      (resultScreen && !resultScreen.classList.contains('hidden')) ||
      (myResultsScreen && !myResultsScreen.classList.contains('hidden'))
    );

    if (hadUser || (!offlineGuestSession && wasViewingProtectedScreen)) {
      clearActiveExamSession();
      unmountCbtDom();

      if (wasViewingProtectedScreen) {
        if (resultScreen) resultScreen.classList.add('hidden');
        if (myResultsScreen) myResultsScreen.classList.add('hidden');
        if (startScreen) startScreen.classList.remove('hidden');
        pushUrlState(null, null, null);
      }
    }

    if (!authReadyResolved) {
      authReadyResolved = true;
      resolveAuthReady();
    }
  }
});

// ── Profile Dropdown Toggle ──────────────────────────
function toggleProfileDropdown(e) {
  if (e) e.stopPropagation();
  if (profileDropdown) profileDropdown.classList.toggle('open');
}

// Close dropdown when clicking anywhere outside
document.addEventListener('click', (e) => {
  if (profileDropdown && profileDropdown.classList.contains('open')) {
    if (!profileWrapper.contains(e.target)) {
      profileDropdown.classList.remove('open');
    }
  }
});

if (profileTrigger) profileTrigger.addEventListener('click', toggleProfileDropdown);

// ── Google Sign In ───────────────────────────────────
async function handleGoogleLogin() {
  if (!nativeBridge.isNetworkOnline()) {
    showToast('You are offline. Open Offline Tests to practice saved papers without signing in.', 'warning');
    return;
  }
  try {
    if (nativeBridge.isCapacitorApp()) {
      await nativeBridge.signInWithNativeGoogle({ signInWithCredential }, auth, GoogleAuthProvider);
      return;
    }
    await signInWithPopup(auth, googleProvider);
    // onAuthStateChanged callback will handle the rest
  } catch (error) {
    console.error('Google sign-in error:', error);
    const errMsg = String(error?.message || error?.code || '');
    if (errMsg.includes('NATIVE_GOOGLE_PLUGIN_MISSING') || errMsg.includes('DEVELOPER_ERROR') || errMsg.includes('10:')) {
      showToast('Native Google Sign-In needs Firebase Android setup (google-services.json + SHA-1). Use Mobile Number login or Offline Mode.', 'warning');
    } else if (error.code === 'auth/popup-blocked') {
      showToast('Popup blocked by browser. Allow popups or sign in with Mobile Number.', 'warning');
    } else if (error.code !== 'auth/popup-closed-by-user' && error.code !== 'auth/cancelled-popup-request' && !errMsg.toLowerCase().includes('cancel')) {
      showToast('Sign-in failed. Please try again.', 'error');
    }
  }
}

// ── Logout ────────────────────────────────────────────
async function handleLogout() {
  // Close dropdown first
  if (profileDropdown) profileDropdown.classList.remove('open');
  offlineGuestSession = false;
  writeCachedUserProfile(null);
  clearActiveExamSession();
  try {
    localStorage.removeItem('current_answers');
    localStorage.removeItem('is_reattempting');
  } catch (e) { }
  try {
    await nativeBridge.signOutNativeGoogle();
    await signOut(auth);
    // onAuthStateChanged will reset currentUser and toggle header UI
  } catch (error) {
    console.error('Sign-out error:', error);
  }
}

// ── Login Modal Controls ─────────────────────────────
function configureLoginModalCopy(titleText, subtitleText, closeBtnText) {
  const subEl = loginModal ? loginModal.querySelector('.card-subtitle') : null;
  if (loginTitle) loginTitle.textContent = titleText;
  if (subEl) subEl.textContent = subtitleText;
  if (modalCloseBtn) modalCloseBtn.textContent = closeBtnText;
}

function showLoginModal(resultData) {
  pendingResultData = resultData;
  pendingAuthAction = null;
  loginModalRequiredForTest = false;
  resetPhoneOtpUI(); // Reset phone OTP state when modal opens
  configureLoginModalCopy(
    'Login Required',
    'Please sign in to save your test results and track your progress.',
    'Skip — view results without saving'
  );
  if (loginModal) loginModal.classList.remove('hidden');
}

function openHeaderLogin() {
  pendingResultData = null;
  pendingAuthAction = null;
  loginModalRequiredForTest = false;
  resetPhoneOtpUI();
  configureLoginModalCopy(
    'Sign In to NJ Hub',
    'Sign in with Google or your NJ Hub account to access mock tests and save your scores.',
    'Close'
  );
  if (loginModal) loginModal.classList.remove('hidden');
}

async function ensureAuthenticatedForTest(resumeCallback, subtitleText = 'Sign in with Google or your NJ Hub account to start this mock test.', offlineContext = null) {
  await waitForAuthReady();
  if (currentUser) return true;

  // Allow offline practice of downloaded tests (or restored cached profile) without network login
  if (!nativeBridge.isNetworkOnline()) {
    const cachedUser = readCachedUserProfile();
    if (cachedUser && cachedUser.uid) {
      offlineGuestSession = true;
      showToast(`Offline mode: continuing as ${cachedUser.displayName || 'saved user'}. Scores will sync when online.`, 'info');
      return true;
    }
    if (offlineContext && offlineContext.exam && offlineContext.testId) {
      const savedTest = await offlineStore.getDownloadedTest(offlineContext.exam, offlineContext.sub, offlineContext.testId);
      if (savedTest) {
        offlineGuestSession = true;
        showToast('Offline mode: practicing locally. Sign in later online to sync scores.', 'info');
        return true;
      }
    }
    if (offlineGuestSession) return true;
  }

  hideGlobalLoader();
  pendingResultData = null;
  pendingAuthAction = typeof resumeCallback === 'function' ? resumeCallback : null;
  loginModalRequiredForTest = true;
  resetPhoneOtpUI();
  configureLoginModalCopy(
    'Sign In to Start Test',
    subtitleText,
    'Cancel'
  );
  if (loginModal) loginModal.classList.remove('hidden');
  return false;
}

function dismissLoginModal() {
  if (loginModal) loginModal.classList.add('hidden');
  const hadPendingResult = Boolean(pendingResultData);
  const wasTestGate = Boolean(loginModalRequiredForTest);
  pendingResultData = null;
  pendingAuthAction = null;
  loginModalRequiredForTest = false;
  resetPhoneOtpUI(); // Reset phone OTP state when modal closes

  if (hadPendingResult) {
    const statusContainer = document.getElementById('save-status-container');
    if (statusContainer) {
      statusContainer.innerHTML = '<div class="save-status info">Score not saved. Login to save your results next time.</div>';
    }
  } else if (wasTestGate) {
    // Ensure a public browsing screen remains visible if triggered from My Results or a direct test URL
    const anyMainVisible = [startScreen, subScreen, testSelectionScreen, myResultsScreen, studyModeScreen]
      .some(el => el && !el.classList.contains('hidden'));
    if (!anyMainVisible) {
      if (testSelectionScreen && selectedCategory && selectedSubCategory) {
        testSelectionScreen.classList.remove('hidden');
      } else if (startScreen) {
        startScreen.classList.remove('hidden');
      }
    }
  }
}

// ── Auth Event Listeners ─────────────────────────────
if (headerLoginBtn) headerLoginBtn.addEventListener('click', openHeaderLogin);
if (dropdownLogout) dropdownLogout.addEventListener('click', handleLogout);
if (modalLoginBtn) modalLoginBtn.addEventListener('click', handleGoogleLogin);
if (modalCloseBtn) modalCloseBtn.addEventListener('click', dismissLoginModal);
if (loginModal) {
  loginModal.addEventListener('click', (e) => {
    if (e.target === loginModal) dismissLoginModal();
  });
}

// ── Phone & Password Auth ────────────────────────────
let isSignupMode = false;

// DOM refs for Phone Auth
const loginTitle = document.getElementById('login-title');
const authNameGroup = document.getElementById('auth-name-group');
const authNameInput = document.getElementById('auth-name-input');
const authPhoneInput = document.getElementById('auth-phone-input');
const authPasswordInput = document.getElementById('auth-password-input');
const togglePasswordBtn = document.getElementById('togglePassword');
const authSubmitBtn = document.getElementById('auth-submit-btn');
const authStatusMsg = document.getElementById('auth-status-msg');
const authToggleText = document.getElementById('auth-toggle-text');
const authToggleBtn = document.getElementById('auth-toggle-btn');

const EYE_OPEN_SVG = `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path><circle cx="12" cy="12" r="3"></circle></svg>`;
const EYE_CLOSED_SVG = `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"></path><line x1="1" y1="1" x2="23" y2="23"></line></svg>`;

if (togglePasswordBtn && authPasswordInput) {
  togglePasswordBtn.addEventListener('click', (e) => {
    e.preventDefault();
    if (authPasswordInput.type === 'password') {
      authPasswordInput.type = 'text';
      togglePasswordBtn.innerHTML = EYE_CLOSED_SVG;
    } else {
      authPasswordInput.type = 'password';
      togglePasswordBtn.innerHTML = EYE_OPEN_SVG;
    }
  });
}

function toggleAuthMode() {
  isSignupMode = !isSignupMode;
  if (isSignupMode) {
    if (loginTitle) loginTitle.textContent = 'Create Account';
    if (authNameGroup) authNameGroup.classList.remove('hidden');
    if (authNameInput) authNameInput.required = true;
    if (authSubmitBtn) authSubmitBtn.textContent = 'Sign up';
    if (authToggleText) authToggleText.textContent = 'Already have an account? ';
    if (authToggleBtn) authToggleBtn.textContent = 'Login';
  } else {
    if (loginTitle) loginTitle.textContent = 'Login Required';
    if (authNameGroup) authNameGroup.classList.add('hidden');
    if (authNameInput) authNameInput.required = false;
    if (authSubmitBtn) authSubmitBtn.textContent = 'Login';
    if (authToggleText) authToggleText.textContent = 'New here? ';
    if (authToggleBtn) authToggleBtn.textContent = 'Sign up';
  }
  hideAuthStatus();
}

function showAuthStatus(msg, isError = false) {
  if (!authStatusMsg) return;
  authStatusMsg.textContent = msg;
  authStatusMsg.className = 'otp-status-msg' + (isError ? ' otp-error' : ' otp-success');
  authStatusMsg.classList.remove('hidden');
}

function hideAuthStatus() {
  if (authStatusMsg) authStatusMsg.classList.add('hidden');
}

function resetPhoneOtpUI() {
  // Keeps old function name to avoid breaking dismissLoginModal calls
  isSignupMode = false;
  if (loginTitle) loginTitle.textContent = 'Login Required';
  if (authNameGroup) authNameGroup.classList.add('hidden');
  if (authNameInput) { authNameInput.value = ''; authNameInput.required = false; }
  if (authPhoneInput) authPhoneInput.value = '';
  if (authPasswordInput) {
    authPasswordInput.value = '';
    authPasswordInput.type = 'password';
  }
  if (togglePasswordBtn) togglePasswordBtn.innerHTML = EYE_OPEN_SVG;
  if (authSubmitBtn) { authSubmitBtn.disabled = false; authSubmitBtn.textContent = 'Login'; }
  if (authToggleText) authToggleText.textContent = 'New here? ';
  if (authToggleBtn) authToggleBtn.textContent = 'Sign up';
  hideAuthStatus();
}

async function handlePhoneAuth() {
  const rawPhone = (authPhoneInput?.value || '').replace(/\s+/g, '');
  const password = (authPasswordInput?.value || '');
  const name = (authNameInput?.value || '').trim();

  if (!/^\d{10}$/.test(rawPhone)) {
    showAuthStatus('Please enter a valid 10-digit mobile number.', true);
    return;
  }

  if (password.length < 6) {
    showAuthStatus('Password must be at least 6 characters.', true);
    return;
  }

  if (isSignupMode && !name) {
    showAuthStatus('Please enter your full name.', true);
    return;
  }

  // Trick: Convert phone to pseudo-email
  const email = `${rawPhone}@mock.com`;

  hideAuthStatus();
  if (authSubmitBtn) {
    authSubmitBtn.disabled = true;
    authSubmitBtn.textContent = isSignupMode ? 'Signing up...' : 'Logging in...';
  }

  try {
    if (isSignupMode) {
      const userCredential = await createUserWithEmailAndPassword(auth, email, password);
      // Update profile with the name
      if (userCredential.user) {
        await updateProfile(userCredential.user, { displayName: name });
      }
    } else {
      await signInWithEmailAndPassword(auth, email, password);
    }

    // Success! onAuthStateChanged will handle the rest and close modal.
  } catch (error) {
    console.error('Phone Auth Error:', error);
    if (authSubmitBtn) {
      authSubmitBtn.disabled = false;
      authSubmitBtn.textContent = isSignupMode ? 'Sign up' : 'Login';
    }

    if (error.code === 'auth/email-already-in-use') {
      showAuthStatus('This phone number is already registered. Please login.', true);
    } else if (error.code === 'auth/wrong-password' || error.code === 'auth/invalid-credential') {
      showAuthStatus('Incorrect phone number or password.', true);
    } else {
      showAuthStatus(error.message || 'Authentication failed. Please try again.', true);
    }
  }
}

// ── Save Result to Firestore + Offline Queue ─────────
function buildFirestoreScorePayload(resultData, userObj) {
  const testId = resultData.testId || '';
  return {
    userId: userObj.uid,
    studentName: userObj.displayName || 'User',
    email: userObj.email || '',
    exam: resultData.exam || '',
    subCategory: resultData.subCategory || '',
    testId: testId,
    totalQuestions: resultData.totalQuestions || 0,
    attempted: resultData.attempted || 0,
    correct: resultData.correct || 0,
    wrong: resultData.wrong || 0,
    score: resultData.score || 0,
    totalMarks: resultData.totalMarks || 0,
    percentage: resultData.percentage || 0,
    sectionBreakdown: resultData.sectionBreakdown || {},
    quizState: resultData.quizState || {},
    timeSpentPerQuestion: resultData.timeSpentPerQuestion || {},
    submittedAt: serverTimestamp()
  };
}

async function saveResultToFirestore(resultData) {
  const statusContainer = document.getElementById('save-status-container');
  if (!statusContainer) return;
  statusContainer.innerHTML = '';

  const effectiveUser = currentUser || (offlineGuestSession ? readCachedUserProfile() : null);
  const testId = resultData.testId || '';
  const subKey = resultData.subCategory || 'default';
  const uidForKey = effectiveUser?.uid || 'offline_guest';
  const scoreDocId = `${uidForKey}_${resultData.exam}_${subKey}_${testId}`;
  const submittedAtMs = Date.now();

  // Always persist locally so My Results and offline review work without internet
  await offlineStore.saveLocalResult(scoreDocId, {
    ...resultData,
    userId: uidForKey,
    studentName: effectiveUser?.displayName || 'Offline User',
    submittedAtMs,
    synced: false
  });

  if (!currentUser || !nativeBridge.isNetworkOnline()) {
    await offlineStore.queuePendingResult(scoreDocId, {
      ...resultData,
      submittedAtMs
    });
    refreshOfflineStatusBanner();
    if (!currentUser && nativeBridge.isNetworkOnline() && !offlineGuestSession) {
      statusContainer.innerHTML = '<div class="save-status info">Saved locally. Login to sync your score to your account.</div>';
    } else if (!currentUser) {
      statusContainer.innerHTML = '<div class="save-status success">✓ Score saved on device · Sign in when online to sync</div>';
    } else {
      statusContainer.innerHTML = '<div class="save-status success">✓ Score saved offline · Will auto-sync when online</div>';
    }
    return;
  }

  try {
    await setDoc(doc(db, 'scores', scoreDocId), buildFirestoreScorePayload(resultData, currentUser));
    await offlineStore.saveLocalResult(scoreDocId, {
      ...resultData,
      userId: currentUser.uid,
      studentName: currentUser.displayName || 'User',
      submittedAtMs,
      synced: true
    });
    await offlineStore.removePendingResult(scoreDocId);
    refreshOfflineStatusBanner();
    statusContainer.innerHTML = '<div class="save-status success">✓ Score saved to your account</div>';
  } catch (error) {
    console.error('Error saving result online, queuing offline:', error);
    await offlineStore.queuePendingResult(scoreDocId, {
      ...resultData,
      submittedAtMs
    });
    refreshOfflineStatusBanner();
    statusContainer.innerHTML = '<div class="save-status success">✓ Saved on device · Will retry sync when connection improves</div>';
  }
}

let _syncInProgress = false;
async function syncPendingOfflineData(showFeedback = false) {
  if (_syncInProgress) return;
  if (!nativeBridge.isNetworkOnline()) {
    if (showFeedback) showToast('Still offline. Connect to the internet to sync.', 'warning');
    return;
  }
  if (!currentUser) {
    if (showFeedback) {
      const pending = await offlineStore.listPendingResults();
      if (pending.length > 0) {
        openHeaderLogin();
        showToast('Sign in to sync your saved offline results to your account.', 'info');
      } else {
        showToast('Nothing pending to sync.', 'info');
      }
    }
    return;
  }

  _syncInProgress = true;
  let syncedCount = 0;
  try {
    const pendingResults = await offlineStore.listPendingResults();
    for (const item of pendingResults) {
      const r = item.resultData;
      if (!r) {
        await offlineStore.removePendingResult(item.key);
        continue;
      }
      const subKey = r.subCategory || 'default';
      const targetDocId = `${currentUser.uid}_${r.exam || ''}_${subKey}_${r.testId || ''}`;
      try {
        await setDoc(doc(db, 'scores', targetDocId), buildFirestoreScorePayload(r, currentUser));
        await offlineStore.saveLocalResult(targetDocId, {
          ...r,
          userId: currentUser.uid,
          studentName: currentUser.displayName || 'User',
          submittedAtMs: r.submittedAtMs || item.queuedAt || Date.now(),
          synced: true
        });
        if (item.key !== targetDocId) {
          await offlineStore.saveLocalResult(item.key, {
            ...r,
            userId: currentUser.uid,
            submittedAtMs: r.submittedAtMs || item.queuedAt || Date.now(),
            synced: true
          });
        }
        await offlineStore.removePendingResult(item.key);
        syncedCount++;
      } catch (err) {
        console.warn('Retry sync failed for', item.key, err);
      }
    }

    const pendingReports = await offlineStore.listPendingErrorReports();
    for (const rep of pendingReports) {
      try {
        await addDoc(collection(db, 'question_errors'), {
          userId: currentUser.uid,
          studentName: currentUser.displayName || rep.studentName || 'User',
          exam: rep.exam || '',
          testId: rep.testId || '',
          reportText: rep.reportText || '',
          createdAt: serverTimestamp()
        });
        await offlineStore.removePendingErrorReport(rep.id);
      } catch (err) {
        console.warn('Retry error report failed:', err);
      }
    }

    await refreshOfflineStatusBanner();
    if (syncedCount > 0) {
      showToast(`Synced ${syncedCount} offline test ${syncedCount === 1 ? 'result' : 'results'} to your account.`, 'success');
    } else if (showFeedback) {
      showToast('All offline results are already synced.', 'info');
    }
  } finally {
    _syncInProgress = false;
  }
}

// ── Report Error ─────────────────────────────────────────
function resetErrorReportUI() {
  const btn = document.getElementById('submitReportBtn') || document.getElementById('submit-error-btn');
  const reportTextElem = document.getElementById('error-report-text');
  const statusElem = document.getElementById('error-report-status');

  if (btn) {
    btn.disabled = false;
    btn.style.display = '';
    btn.classList.remove('hidden');
    btn.textContent = 'Submit Report';
  }
  if (reportTextElem) {
    reportTextElem.value = '';
  }
  if (statusElem) {
    statusElem.textContent = '';
    statusElem.className = '';
  }
}
window.resetErrorReportUI = resetErrorReportUI;

window.submitErrorReport = async function () {
  const reportTextElem = document.getElementById('error-report-text');
  const statusElem = document.getElementById('error-report-status');
  const btn = document.getElementById('submitReportBtn') || document.getElementById('submit-error-btn');

  if (!reportTextElem || !statusElem) return;

  const reportText = reportTextElem.value.trim();
  if (!reportText) {
    statusElem.textContent = 'Please enter a description of the error.';
    statusElem.className = 'error';
    return;
  }

  if (!currentUser && !offlineGuestSession) {
    statusElem.textContent = 'You must be logged in to submit a report.';
    statusElem.className = 'error';
    return;
  }

  if (btn) {
    btn.disabled = true;
    btn.textContent = 'Submitting...';
  }
  statusElem.textContent = '';

  if (!nativeBridge.isNetworkOnline() || !currentUser) {
    try {
      await offlineStore.queuePendingErrorReport({
        userId: currentUser?.uid || 'offline_guest',
        studentName: currentUser?.displayName || 'Offline User',
        exam: selectedCategory,
        testId: selectedTestId,
        reportText
      });
      reportTextElem.value = '';
      statusElem.textContent = 'Saved offline — will submit automatically when back online.';
      statusElem.className = 'success';
      if (btn) btn.textContent = 'Queued ✓';
      setTimeout(() => resetErrorReportUI(), 3000);
    } catch (err) {
      statusElem.textContent = 'Could not save report offline.';
      statusElem.className = 'error';
      if (btn) {
        btn.disabled = false;
        btn.textContent = 'Submit Report';
      }
    }
    return;
  }

  try {
    await addDoc(collection(db, 'question_errors'), {
      userId: currentUser.uid,
      studentName: currentUser.displayName,
      exam: selectedCategory,
      testId: selectedTestId,
      reportText: reportText,
      createdAt: serverTimestamp()
    });

    reportTextElem.value = '';
    statusElem.textContent = 'Thank you for your feedback!';
    statusElem.className = 'success';
    if (btn) {
      btn.textContent = 'Submitted ✓';
    }
    setTimeout(() => {
      resetErrorReportUI();
    }, 3000);
  } catch (error) {
    console.error('Error submitting report:', error);
    statusElem.textContent = 'Failed to submit report. Please try again.';
    statusElem.className = 'error';
    if (btn) {
      btn.disabled = false;
      btn.style.display = '';
      btn.classList.remove('hidden');
      btn.textContent = 'Submit Report';
    }
  }
};


// ── Scoring & Sectional Constants ────────────────────
const CORRECT_MARKS = 1;
const WRONG_PENALTY = 0.25;

const EXAM_MARKING_RULES = {
  banking: { default: { positive: 1, negative: 0.25 } },
  railways: { default: { positive: 1, negative: 1 / 3 } },
  ssc_cgl: { default: { positive: 2, negative: 0.5 }, tier2: { positive: 3, negative: 1 } },
  ssc_chsl: { default: { positive: 2, negative: 0.5 }, tier2: { positive: 3, negative: 1 } },
  ssc_cpo: { default: { positive: 1, negative: 0.25 } },
  ssc_gd: { default: { positive: 2, negative: 0.25 } },
  ssc_mts: {
    default: { positive: 3, negative: 1 },
    sections: {
      reasoning: { positive: 3, negative: 0 },
      quant: { positive: 3, negative: 0 }
    }
  },
  upsc: {
    default: { positive: 2, negative: 2 / 3 },
    subCategories: {
      upsc_gs: { positive: 2, negative: 2 / 3 },
      upsc_capf: { positive: 2, negative: 2 / 3 },
      upsc_csat: { positive: 2.5, negative: 2.5 / 3 },
      upsc_epfo: { positive: 2.5, negative: 2.5 / 3 },
      upsc_nda: { positive: 2.5, negative: 2.5 / 3 },
      upsc_cds: { positive: 1, negative: 1 / 3 }
    }
  },
  apsc_cce: {
    default: { positive: 2, negative: 0.5 },
    subCategories: {
      apsc_gs: { positive: 2, negative: 0.5 },
      apsc_csat: { positive: 2.5, negative: 0.625 }
    }
  },
  assam_police: {
    default: { positive: 0.5, negative: 0 },
    si: { positive: 1, negative: 0.5 }
  },
  adre: { default: { positive: 1, negative: 0.25 } },
  assam_tet: { default: { positive: 1, negative: 0 } },
  agniveer: {
    default: { positive: 2, negative: 0.5 },
    armyTechClerk: { positive: 4, negative: 1 },
    subCategories: {
      agniveer_army: { positive: 2, negative: 0.5 },
      agniveer_navy: { positive: 1, negative: 0.25 },
      agniveer_airforce: { positive: 1, negative: 0.25 },
      cds_nda: { positive: 2.5, negative: 2.5 / 3 }
    }
  },
  weekly_quiz: { default: { positive: 1, negative: 0.25 } },
  others: { default: { positive: 1, negative: 0.25 } }
};

function formatMarkNum(val) {
  const n = Number(val);
  if (!Number.isFinite(n)) return '0';
  if (Math.abs(n - Math.round(n)) < 1e-6) return String(Math.round(n));
  if (Math.abs(n * 16 - Math.round(n * 16)) < 1e-6) return String(parseFloat(n.toFixed(4)));
  return String(parseFloat(n.toFixed(2)));
}

function getMarkingScheme(category, subCategory = '', sectionKey = '', testMeta = null, questionObj = null) {
  const cat = String(category || '').toLowerCase().trim();
  const sub = String(subCategory || '').toLowerCase().trim();
  const sec = String(sectionKey || '').toLowerCase().trim();
  const titleHint = `${sub} ${(testMeta && (testMeta.testName || testMeta.title)) || selectedTestTitle || ''} ${selectedTestId || ''}`.toLowerCase();
  const stage = typeof detectTestStage === 'function' ? detectTestStage(testMeta || titleHint, cat, sub) : '';

  const rules = EXAM_MARKING_RULES[cat];
  let scheme = rules && rules.default
    ? { positive: rules.default.positive, negative: rules.default.negative }
    : { positive: CORRECT_MARKS, negative: WRONG_PENALTY };

  if (rules && rules.subCategories && sub && rules.subCategories[sub]) {
    scheme = { ...rules.subCategories[sub] };
  }

  if (cat === 'banking' && stage === 'stage2' && (sub === 'rrb_clerk' || sub === 'rrb_po' || /\brrb[\s_-]*(?:clerk|po)\b/i.test(titleHint))) {
    if (sec === 'reasoning' || sec === 'quant') {
      scheme = { positive: 1.25, negative: 0.3125 };
    } else if (sec === 'computer') {
      scheme = { positive: 0.5, negative: 0.125 };
    } else {
      scheme = { positive: 1, negative: 0.25 };
    }
  } else if ((cat === 'ssc_cgl' || cat === 'ssc_chsl') && rules.tier2 && /\b(tier[\s_-]*2|tier[\s_-]*ii|mains)\b/i.test(titleHint)) {
    scheme = { ...rules.tier2 };
  } else if (cat === 'assam_police' && rules.si && /\b(si|sub[\s_-]*inspector)\b/i.test(titleHint)) {
    scheme = { ...rules.si };
  } else if (cat === 'agniveer' && rules.armyTechClerk && (!sub || sub === 'agniveer_army') && /\b(clerk|tech|technical|store[\s_-]*keeper|skt)\b/i.test(titleHint)) {
    scheme = { ...rules.armyTechClerk };
  }

  if (rules && rules.sections && sec && rules.sections[sec]) {
    scheme = { ...rules.sections[sec] };
  }

  if (testMeta && typeof testMeta === 'object') {
    const topPos = testMeta.positiveMarks ?? testMeta.correctMarks;
    const topNeg = testMeta.negativeMarks ?? testMeta.wrongPenalty;
    if (topPos != null && Number.isFinite(Number(topPos))) scheme.positive = Number(topPos);
    if (topNeg != null && Number.isFinite(Number(topNeg))) scheme.negative = Math.abs(Number(topNeg));

    const secOverride = testMeta.sectionMarking && sec ? testMeta.sectionMarking[sec] : null;
    if (secOverride && typeof secOverride === 'object') {
      const sPos = secOverride.positiveMarks ?? secOverride.correctMarks ?? secOverride.marks;
      const sNeg = secOverride.negativeMarks ?? secOverride.wrongPenalty;
      if (sPos != null && Number.isFinite(Number(sPos))) scheme.positive = Number(sPos);
      if (sNeg != null && Number.isFinite(Number(sNeg))) scheme.negative = Math.abs(Number(sNeg));
    }
  }

  if (questionObj && typeof questionObj === 'object') {
    if (questionObj.positiveMarks != null && Number.isFinite(Number(questionObj.positiveMarks))) {
      scheme.positive = Number(questionObj.positiveMarks);
    }
    if (questionObj.negativeMarks != null && Number.isFinite(Number(questionObj.negativeMarks))) {
      scheme.negative = Math.abs(Number(questionObj.negativeMarks));
    }
  }

  return {
    positive: Math.max(0, Number(scheme.positive) || 0),
    negative: Math.max(0, Number(scheme.negative) || 0)
  };
}

function getExamMarkingSummary(category, subCategory = '', sectionOrder = [], testMeta = null) {
  const secs = (Array.isArray(sectionOrder) && sectionOrder.length > 0) ? sectionOrder : [''];
  const variants = [];
  const seen = new Set();

  secs.forEach(sec => {
    const s = getMarkingScheme(category, subCategory, sec, testMeta);
    const key = `${formatMarkNum(s.positive)}|${formatMarkNum(s.negative)}`;
    if (!seen.has(key)) {
      seen.add(key);
      variants.push(s);
    }
  });

  if (variants.length === 1) {
    const s = variants[0];
    const posStr = formatMarkNum(s.positive);
    const negStr = formatMarkNum(s.negative);
    const fracHint = Math.abs(s.negative - 1 / 3) < 0.01 ? ' (1/3)' : (Math.abs(s.negative - 2 / 3) < 0.01 ? ' (2/3)' : '');
    const negLabel = s.negative > 0 ? `−${negStr}${fracHint}` : 'No negative';
    return {
      positive: s.positive,
      negative: s.negative,
      isVariable: false,
      correctChip: `+${posStr} Correct`,
      wrongChip: s.negative > 0 ? `−${negStr}${fracHint} Wrong` : 'No Negative',
      combinedText: `+${posStr} / ${negLabel}`,
      ruleHtml: `<strong>+${posStr}</strong> per correct answer, <strong>${s.negative > 0 ? '−' + negStr + fracHint : '0'}</strong> negative penalty per wrong answer.`
    };
  }

  // Section-varying exam (e.g., SSC MTS Session I vs Session II)
  const posSet = [...new Set(variants.map(v => `+${formatMarkNum(v.positive)}`))];
  const posCombined = posSet.join(' / ');
  const negCombined = variants.map(v => (v.negative > 0 ? `−${formatMarkNum(v.negative)}` : '0')).join(' / ');
  return {
    positive: variants[0].positive,
    negative: variants[variants.length - 1].negative,
    isVariable: true,
    correctChip: `${posCombined} Correct`,
    wrongChip: String(category).toLowerCase() === 'ssc_mts' ? '0 (S1) / −1 (S2)' : `${negCombined} Wrong`,
    combinedText: String(category).toLowerCase() === 'ssc_mts' ? '+3 | 0 (S1) / −1 (S2)' : `${posCombined} / ${negCombined}`,
    ruleHtml: String(category).toLowerCase() === 'ssc_mts'
      ? '<strong>+3</strong> per correct answer; <strong>No negative (0)</strong> in Reasoning &amp; Maths (Session I) and <strong>−1</strong> in GA &amp; English (Session II).'
      : `Section-specific marking applies: <strong>${posCombined}</strong> correct / <strong>${negCombined}</strong> negative.`
  };
}

const CBT_THEME_CLASSES = [
  'cbt-theme-banking',
  'cbt-theme-ssc',
  'cbt-theme-railways',
  'cbt-theme-upsc',
  'cbt-theme-state',
  'cbt-theme-defence'
];

const EXAM_STRUCTURE_RULES = {
  banking: {
    themeClass: 'cbt-theme-banking',
    timingMode: 'sectional',
    overallDurationSeconds: 60 * 60,
    sectionDurationSeconds: 20 * 60,
    allowModeSwitch: false,
    chipTimeLabel: '25m Reas / 20m Math'
  },
  ssc_cgl: {
    themeClass: 'cbt-theme-ssc',
    timingMode: 'sectional',
    overallDurationSeconds: 60 * 60,
    tier2DurationSeconds: 120 * 60,
    sectionDurationSeconds: 15 * 60,
    allowModeSwitch: true,
    chipTimeLabel: '15m / Section'
  },
  ssc_chsl: {
    themeClass: 'cbt-theme-ssc',
    timingMode: 'sectional',
    overallDurationSeconds: 60 * 60,
    tier2DurationSeconds: 120 * 60,
    sectionDurationSeconds: 15 * 60,
    allowModeSwitch: true,
    chipTimeLabel: '15m / Section'
  },
  ssc_cpo: {
    themeClass: 'cbt-theme-ssc',
    timingMode: 'sectional',
    overallDurationSeconds: 120 * 60,
    sectionDurationSeconds: 15 * 60,
    allowModeSwitch: true,
    chipTimeLabel: '15m / Section'
  },
  ssc_gd: {
    themeClass: 'cbt-theme-ssc',
    timingMode: 'sectional',
    overallDurationSeconds: 60 * 60,
    sectionDurationSeconds: 15 * 60,
    allowModeSwitch: true,
    chipTimeLabel: '15m / Section'
  },
  ssc_mts: {
    themeClass: 'cbt-theme-ssc',
    timingMode: 'session',
    overallDurationSeconds: 90 * 60,
    sectionDurationSeconds: 15 * 60,
    sessions: [
      { name: 'Session I', sections: ['reasoning', 'quant'], seconds: 45 * 60 },
      { name: 'Session II', sections: ['gk', 'english', 'hindi'], seconds: 45 * 60 }
    ],
    allowModeSwitch: false,
    chipTimeLabel: '45m + 45m Sessions'
  },
  railways: {
    themeClass: 'cbt-theme-railways',
    timingMode: 'overall',
    overallDurationSeconds: 90 * 60,
    alpDurationSeconds: 60 * 60,
    sectionDurationSeconds: 15 * 60,
    allowModeSwitch: true,
    chipTimeLabel: '90m Combined'
  },
  upsc: {
    themeClass: 'cbt-theme-upsc',
    timingMode: 'overall',
    overallDurationSeconds: 120 * 60,
    sectionDurationSeconds: 15 * 60,
    allowModeSwitch: false,
    multiStatementFormat: true,
    chipTimeLabel: '120m Combined'
  },
  apsc_cce: {
    themeClass: 'cbt-theme-upsc',
    timingMode: 'overall',
    overallDurationSeconds: 120 * 60,
    sectionDurationSeconds: 15 * 60,
    allowModeSwitch: false,
    multiStatementFormat: true,
    chipTimeLabel: '120m Combined'
  },
  adre: {
    themeClass: 'cbt-theme-state',
    timingMode: 'overall',
    overallDurationSeconds: 120 * 60,
    graduateDurationSeconds: 150 * 60,
    sectionDurationSeconds: 15 * 60,
    allowModeSwitch: true,
    multiStatementFormat: true,
    chipTimeLabel: '120m Combined'
  },
  assam_police: {
    themeClass: 'cbt-theme-state',
    timingMode: 'overall',
    overallDurationSeconds: 120 * 60,
    sectionDurationSeconds: 15 * 60,
    allowModeSwitch: true,
    chipTimeLabel: '120m Combined'
  },
  assam_tet: {
    themeClass: 'cbt-theme-state',
    timingMode: 'overall',
    overallDurationSeconds: 150 * 60,
    sectionDurationSeconds: 15 * 60,
    allowModeSwitch: true,
    chipTimeLabel: '150m Combined'
  },
  agniveer: {
    themeClass: 'cbt-theme-defence',
    timingMode: 'overall',
    overallDurationSeconds: 60 * 60,
    navyMrDurationSeconds: 30 * 60,
    sectionDurationSeconds: 15 * 60,
    allowModeSwitch: true,
    chipTimeLabel: '60m Combined'
  },
  weekly_quiz: {
    themeClass: 'cbt-theme-banking',
    timingMode: 'overall',
    overallDurationSeconds: 15 * 60,
    sectionDurationSeconds: 15 * 60,
    allowModeSwitch: false,
    chipTimeLabel: '10 Minutes'
  },
  others: {
    themeClass: 'cbt-theme-banking',
    timingMode: 'overall',
    overallDurationSeconds: 60 * 60,
    sectionDurationSeconds: 15 * 60,
    allowModeSwitch: true,
    chipTimeLabel: '60m Combined'
  }
};

function normalizeQuestionSection(rawSection) {
  const sec = String(rawSection || 'reasoning').toLowerCase().trim();
  if (
    sec === 'math' || sec === 'mathematics' || sec === 'maths' ||
    sec === 'qa' || sec === 'm' || sec === 'numerical ability' ||
    sec === 'numerical_ability' || sec === 'quantitative aptitude' ||
    sec === 'quantitative_aptitude' || sec === 'mathematical abilities'
  ) return 'quant';
  if (
    sec === 'general knowledge' || sec === 'general_knowledge' ||
    sec === 'general awareness' || sec === 'general_awareness' ||
    sec === 'general studies' || sec === 'general_studies' ||
    sec === 'ga' || sec === 'gs'
  ) return 'gk';
  if (
    sec === 'computer' || sec === 'comp' || sec === 'computer knowledge' ||
    sec === 'computer_knowledge' || sec === 'computer awareness' ||
    sec === 'computer_awareness'
  ) return 'computer';
  if (sec === 'reasoning ability' || sec === 'reasoning_ability' || sec === 'general intelligence') return 'reasoning';
  if (sec === 'english language' || sec === 'english_language') return 'english';
  if (sec === 'hindi language' || sec === 'hindi_language') return 'hindi';
  return sec;
}

function getExamStageMetadata(category, subCategory = '') {
  const cat = String(category || '').toLowerCase().trim();
  const sub = String(subCategory || '').toLowerCase().trim();

  if (cat === 'banking' && sub !== 'subject_wise') {
    return { isTwoStage: true, stage1Label: 'Prelims', stage2Label: 'Mains' };
  }
  if ((cat === 'ssc_cgl' || cat === 'ssc_chsl') && sub !== 'speed_booster' && sub !== 'speed_boost') {
    return { isTwoStage: true, stage1Label: 'Tier-I (Prelims)', stage2Label: 'Tier-II (Mains)' };
  }
  if (cat === 'ssc_cpo' && sub !== 'speed_booster' && sub !== 'speed_boost') {
    return { isTwoStage: true, stage1Label: 'Paper-I', stage2Label: 'Paper-II' };
  }
  if (cat === 'railways' && ['rrb_ntpc', 'rrb_alp', 'rrb_technician', 'rrb_je', 'full_mock', 'previous_year'].includes(sub)) {
    return { isTwoStage: true, stage1Label: 'CBT-1', stage2Label: 'CBT-2' };
  }
  if ((cat === 'upsc' || cat === 'apsc_cce') && sub !== 'speed_booster' && sub !== 'speed_boost') {
    return { isTwoStage: true, stage1Label: 'Prelims', stage2Label: 'Mains' };
  }
  return { isTwoStage: false, stage1Label: 'Prelims', stage2Label: 'Mains' };
}

function detectTestStage(testDataOrTitle, category = '', subCategory = '') {
  const cat = String(category || '').toLowerCase().trim();
  const sub = String(subCategory || '').toLowerCase().trim();
  const stageMeta = getExamStageMetadata(cat, sub);

  if (testDataOrTitle && typeof testDataOrTitle === 'object') {
    const explicit = String(
      testDataOrTitle.stage || testDataOrTitle.tier || testDataOrTitle.phase || testDataOrTitle.examStage || ''
    ).toLowerCase().trim();
    if (explicit) {
      if (/\b(mains?|tier[\s_-]*(?:2|ii)|cbt[\s_-]*(?:2|ii)|phase[\s_-]*(?:2|ii)|paper[\s_-]*(?:2|ii)|stage[\s_-]*(?:2|ii)|2)\b/i.test(explicit)) {
        return 'stage2';
      }
      if (/\b(prelims?|preliminary|tier[\s_-]*(?:1|i)|cbt[\s_-]*(?:1|i)|phase[\s_-]*(?:1|i)|paper[\s_-]*(?:1|i)|stage[\s_-]*(?:1|i)|pre|1)\b/i.test(explicit)) {
        return 'stage1';
      }
    }
  }

  const hint = (testDataOrTitle && typeof testDataOrTitle === 'object')
    ? `${testDataOrTitle.testName || ''} ${testDataOrTitle.title || ''} ${testDataOrTitle.testId || ''} ${testDataOrTitle.section || ''} ${testDataOrTitle.subject || ''}`.toLowerCase()
    : String(testDataOrTitle || '').toLowerCase();

  const isStage2ByWord =
    /\b(mains?|tier[\s_-]*(?:2|ii)|cbt[\s_-]*(?:2|ii)|phase[\s_-]*(?:2|ii)|stage[\s_-]*(?:2|ii))\b/i.test(hint) ||
    /[-_](?:mains|tier2|cbt2|phase2)(?:[-_]|$)/i.test(hint) ||
    (cat === 'ssc_cpo' && /\bpaper[\s_-]*(?:2|ii)\b/i.test(hint));
  if (isStage2ByWord) return 'stage2';

  const isStage1ByWord =
    /\b(prelims?|preliminary|tier[\s_-]*(?:1|i)|cbt[\s_-]*(?:1|i)|phase[\s_-]*(?:1|i)|stage[\s_-]*(?:1|i))\b/i.test(hint) ||
    /[-_](?:prelims|pre|tier1|cbt1|phase1)(?:[-_]|$)/i.test(hint) ||
    (cat === 'ssc_cpo' && /\bpaper[\s_-]*(?:1|i)\b/i.test(hint));
  if (isStage1ByWord) return 'stage1';

  return stageMeta.isTwoStage ? 'stage1' : '';
}

function getExamStructureConfig(category, subCategory = '', testMeta = null) {
  const cat = String(category || '').toLowerCase().trim();
  const sub = String(subCategory || '').toLowerCase().trim();
  const titleHint = `${sub} ${(testMeta && (testMeta.testName || testMeta.title)) || selectedTestTitle || ''} ${selectedTestId || ''}`.toLowerCase();
  const stage = detectTestStage(testMeta || titleHint, cat, sub);

  const rule = EXAM_STRUCTURE_RULES[cat] || EXAM_STRUCTURE_RULES.others;
  const defaultSectionSecs = Number(rule.sectionDurationSeconds) > 0
    ? Number(rule.sectionDurationSeconds)
    : (cat === 'banking' ? 20 * 60 : cat === 'weekly_quiz' ? 15 * 60 : 15 * 60);
  let mode = rule.timingMode;
  let overallSecs = rule.overallDurationSeconds;
  let sessions = Array.isArray(rule.sessions) ? rule.sessions.map(s => ({ ...s, sections: [...s.sections] })) : null;
  let allowSwitch = Boolean(rule.allowModeSwitch);
  let chipTimeLabel = rule.chipTimeLabel || `${Math.round(overallSecs / 60)}m Combined`;

  if ((cat === 'ssc_cgl' || cat === 'ssc_chsl') && stage === 'stage2') {
    mode = 'session';
    overallSecs = 135 * 60;
    allowSwitch = false;
    sessions = [
      { name: 'Section I (Math & Reas)', sections: ['quant', 'reasoning'], seconds: 60 * 60 },
      { name: 'Section II (Eng & GA)', sections: ['english', 'gk'], seconds: 60 * 60 },
      { name: 'Section III (Computer)', sections: ['computer'], seconds: 15 * 60 }
    ];
    chipTimeLabel = 'Tier-II (60m + 60m + 15m)';
  } else if (cat === 'ssc_cpo' && stage === 'stage2') {
    mode = 'overall';
    overallSecs = 120 * 60;
    allowSwitch = false;
    chipTimeLabel = 'Paper-II (120m English)';
  } else if (cat === 'banking') {
    const isRrb = (sub === 'rrb_clerk' || sub === 'rrb_po' || /\brrb[\s_-]*(?:clerk|po)\b/i.test(titleHint));
    if (stage === 'stage2') {
      if (isRrb) {
        mode = 'sectional';
        overallSecs = 120 * 60;
        allowSwitch = false;
        chipTimeLabel = 'Sectional Mains (120m)';
      } else {
        mode = 'sectional';
        overallSecs = 160 * 60;
        allowSwitch = false;
        chipTimeLabel = 'Sectional Mains Timer';
      }
    } else if (!isRrb) {
      chipTimeLabel = '20m / Section';
    }
  } else if (cat === 'railways') {
    if (stage === 'stage2') {
      if (sub === 'rrb_alp' || /\balp\b/i.test(titleHint)) {
        overallSecs = 150 * 60;
        chipTimeLabel = 'CBT-2 (150m Part A+B)';
      } else if (sub === 'rrb_technician' || sub === 'rrb_je' || /\b(technician|tech|je)\b/i.test(titleHint)) {
        overallSecs = 120 * 60;
        chipTimeLabel = 'CBT-2 (120m)';
      } else {
        overallSecs = 90 * 60;
        chipTimeLabel = 'CBT-2 (90m)';
      }
    } else if (rule.alpDurationSeconds && (sub === 'rrb_alp' || sub === 'rrb_je' || /\b(alp|je)\b/i.test(titleHint))) {
      overallSecs = rule.alpDurationSeconds;
      chipTimeLabel = '60m Combined';
    }
  } else if ((cat === 'upsc' || cat === 'apsc_cce') && stage === 'stage2') {
    overallSecs = 180 * 60;
    chipTimeLabel = 'Mains (180m)';
  } else if (cat === 'adre' && rule.graduateDurationSeconds && /\b(grad|bachelor|150)\b/i.test(titleHint)) {
    overallSecs = rule.graduateDurationSeconds;
  } else if (cat === 'agniveer' && rule.navyMrDurationSeconds && (sub === 'agniveer_navy' || /\bnavy\b/i.test(titleHint)) && /\bmr\b/i.test(titleHint)) {
    overallSecs = rule.navyMrDurationSeconds;
  }

  if (sub === 'subject_wise') {
    mode = 'overall';
    overallSecs = defaultSectionSecs;
    allowSwitch = false;
    chipTimeLabel = `${Math.round(overallSecs / 60)}m Subject Test`;
  } else if (sub === 'speed_booster' || sub === 'speed_boost') {
    mode = 'overall';
    overallSecs = 15 * 60;
    allowSwitch = false;
    chipTimeLabel = '15m Speed Booster';
  }

  if (testMeta && typeof testMeta === 'object') {
    const metaDur = testMeta.overallMinutes ?? testMeta.durationMinutes;
    if (metaDur != null && Number.isFinite(Number(metaDur)) && Number(metaDur) > 0) {
      overallSecs = Math.round(Number(metaDur) * 60);
    }
    if (testMeta.timingMode === 'overall' || testMeta.timingMode === 'sectional' || testMeta.timingMode === 'session') {
      mode = testMeta.timingMode;
    }
  }

  return {
    themeClass: rule.themeClass || 'cbt-theme-banking',
    timingMode: mode,
    overallDurationSeconds: overallSecs,
    sectionDurationSeconds: defaultSectionSecs,
    sessions,
    allowModeSwitch: allowSwitch,
    multiStatementFormat: Boolean(rule.multiStatementFormat),
    chipTimeLabel
  };
}

function formatMultiStatementQuestion(rawText) {
  let text = String(rawText || '');
  if (!text) return text;
  // Add clean breaks for UPSC / APSC / ADRE multi-statement items when packed onto one line
  text = text
    .replace(/\s+(Statement[-\s]*(?:II|III|2|3)\b)/gi, '\n$1')
    .replace(/\s+(Reason\s*\(R\)|कथन\s*II|कारण\s*\(R\))/gi, '\n$1')
    .replace(/([^\n])\s+(\b(?:[1-4])\.\s+)/g, '$1\n$2')
    .replace(/\s+(Which of the statements?|How many of the|Select the correct answer|Choose the correct code)/gi, '\n\n$1');
  return text;
}

function getActiveExamSessions() {
  const cfg = getExamStructureConfig(selectedCategory, selectedSubCategory, selectedTestMeta);
  if (!cfg.sessions || !SECTION_ORDER.length) return [];
  const active = [];
  cfg.sessions.forEach(s => {
    const matched = SECTION_ORDER.filter(sec => s.sections.includes(sec));
    if (matched.length > 0) {
      active.push({ name: s.name, seconds: s.seconds, sections: matched });
    }
  });
  const assigned = new Set(active.flatMap(s => s.sections));
  const leftover = SECTION_ORDER.filter(sec => !assigned.has(sec));
  if (leftover.length > 0) {
    if (active.length > 0) active[active.length - 1].sections.push(...leftover);
    else active.push({ name: 'Session I', seconds: cfg.overallDurationSeconds, sections: leftover });
  }
  return active;
}

function getSessionIndexForSection(secKey) {
  const sessions = getActiveExamSessions();
  for (let i = 0; i < sessions.length; i++) {
    if (sessions[i].sections.includes(secKey)) return i;
  }
  return 0;
}

function hasNextSessionGroup() {
  const sessions = getActiveExamSessions();
  const currentSecKey = SECTION_ORDER[activeSectionIndex];
  const curSessIdx = getSessionIndexForSection(currentSecKey);
  return curSessIdx >= 0 && curSessIdx < sessions.length - 1;
}

function moveToNextSessionGroup() {
  const sessions = getActiveExamSessions();
  const currentSecKey = SECTION_ORDER[activeSectionIndex];
  const curSessIdx = getSessionIndexForSection(currentSecKey);
  if (curSessIdx < sessions.length - 1) {
    sessions[curSessIdx].sections.forEach(s => completedSections.add(s));
    const nextSessFirstSec = sessions[curSessIdx + 1].sections[0];
    const nextIdx = SECTION_ORDER.indexOf(nextSessFirstSec);
    if (timerInterval) {
      clearInterval(timerInterval);
      timerInterval = null;
    }
    if (nextIdx > -1) {
      activeSectionIndex = nextIdx;
      currentIndex = 0;
      startSectionQuiz();
      return;
    }
  }
  if (timerInterval) {
    clearInterval(timerInterval);
    timerInterval = null;
  }
  showResult();
}

// Define the sequence of sections and timing (e.g., 15 minutes per section)
let SECTION_ORDER = ['reasoning', 'gk', 'quant', 'english'];
const SECTION_NAMES = {
  'reasoning': 'Reasoning Ability',
  'gk': 'Weekly GS & General Awareness',
  'quant': 'Quantitative Aptitude',
  'english': 'General English',
  'hindi': 'Hindi',
  'computer': 'Computer Knowledge',
  'weekly_ca': 'Weekly Current Affairs',
  'assam_ne_ca': 'Assam & NE Current Affairs + GK',
  'history_culture': 'Indian History & Art/Culture',
  'polity': 'Indian Polity & Constitution',
  'geography': 'Geography (India, World & Assam)',
  'general_science': 'General Science (NCERT 8–10)',
  'economy_budget': 'Indian Economy & Budget',
  'banking_awareness': 'Banking & Financial Awareness',
  'static_gk': 'Static GK',
  'general': 'General',
  'assamese': 'Assamese',
  'bengali': 'Bengali',
  'bodo': 'Bodo'
};
let TIME_PER_SECTION = 15 * 60; // 15 minutes default

// ── State ────────────────────────────────────────────
let allQuestionsBySection = {}; // Organizes questions by subject
let activeSectionIndex = 0;     // Tracks active subject index (0 to 3)
let questions = [];             // Current active section's questions
let currentIndex = 0;
let score = 0;
let correctCount = 0;
let wrongCount = 0;
let selectedOption = -1;
let answered = false;
let sectionTimeLeft = TIME_PER_SECTION;
let timerInterval = null;
let selectedCategory = '';
let selectedSubCategory = '';
let selectedTestId = '';         // Tracks the active test ID
let selectedTestTitle = '';      // Tracks the active test display title
let selectedTestMeta = null;     // Optional Firestore test metadata overrides
let customOverallDurationSeconds = null; // Optional user-picked timer duration for Subject-Wise tests (0 = No Timer)
let loadedSectionOrder = [];     // Master loaded sections prior to language filter
let completedSections = new Set(); // Tracks completed timed sections in sectional mode
let questionLiveTimerInterval = null; // 1s live timer for current question badge
let quizState = [];             // Global state tracking array for tracking answers
let selectedMockTestLanguage = 'en'; // Tracks the selected default language for mocks
let questionStartTime = 0;      // Timestamp when current question was loaded
let timeSpentPerQuestion = {};  // { sectionKey: [seconds, ...] }
let timingMode = 'sectional';   // 'sectional' or 'overall'
let isStudyMode = false;        // Study Mode flag
let studyAllRevealed = false;   // Track if all study answers are revealed
let activeStudySectionIndex = 0;

const categoryNames = {
  'ssc_gd': 'SSC GD',
  'ssc_cgl': 'SSC CGL',
  'ssc_chsl': 'SSC CHSL',
  'ssc_mts': 'SSC MTS',
  'ssc_cpo': 'SSC CPO',
  'upsc': 'UPSC',
  'assam_police': 'Assam Police',
  'agniveer': 'Agniveer',
  'adre': 'ADRE Grade 3 & 4',
  'apsc_cce': 'APSC CCE',
  'assam_tet': 'Assam TET',
  'banking': 'Banking',
  'railways': 'Railways',
  'weekly_quiz': 'Weekly Quiz',
  'others': 'Others'
};

const categoryIcons = {
  'ssc_gd': '🎖️',
  'ssc_cgl': '💼',
  'ssc_chsl': '📄',
  'ssc_mts': '🛠️',
  'ssc_cpo': '🛡️',
  'upsc': '🏛️',
  'assam_police': '👮',
  'agniveer': '🔥',
  'adre': '📋',
  'apsc_cce': '🎯',
  'assam_tet': '🎓',
  'banking': '🏦',
  'railways': '🚃',
  'weekly_quiz': '📚',
  'others': '📝'
};

const RECENT_TESTS_KEY = 'nju_recent_tests';
const MAX_RECENT_TESTS = 4;
const DEFAULT_RECENT_TESTS = [
  { exam: 'ssc_cgl', sub: null, title: 'SSC CGL', subtitle: 'SSC CGL', icon: '💼' },
  { exam: 'banking', sub: null, title: 'Banking', subtitle: 'Banking', icon: '🏦' },
  { exam: 'railways', sub: null, title: 'Railways', subtitle: 'Railways', icon: '🚃' },
  { exam: 'adre', sub: null, title: 'ADRE', subtitle: 'ADRE Grade 3 & 4', icon: '📋' }
];

function formatFallbackLabel(val) {
  return String(val || '')
    .replace(/[_-]+/g, ' ')
    .trim()
    .replace(/\b\w/g, c => c.toUpperCase());
}

const GENERIC_SUB_TYPES = new Set(['full_mock', 'subject_wise', 'previous_year', 'speed_booster', 'speed_boost']);
const POST_EXAM_CATEGORIES = new Set(['banking', 'railways', 'assam_tet', 'agniveer', 'upsc', 'apsc_cce']);

function buildRecentExamEntry(exam, sub = null, visitedAt = Date.now()) {
  if (!exam) return null;
  // Keep sub-category only when it represents a distinct exam/post (e.g. RRB Clerk, RRB NTPC, Agniveer Army)
  const isExamSub = (POST_EXAM_CATEGORIES.has(exam) && sub && !GENERIC_SUB_TYPES.has(sub));
  const cleanSub = isExamSub ? sub : null;
  const catName = categoryNames[exam] || formatFallbackLabel(exam);
  const subItems = (typeof SUB_CATEGORIES !== 'undefined' && (SUB_CATEGORIES[exam] || SUB_CATEGORIES._default)) || [];
  const subMeta = cleanSub ? subItems.find(item => item.key === cleanSub) : null;
  const subLabel = subMeta ? subMeta.name.replace(/\s*\([^)]*\)/g, '').trim() : (cleanSub ? formatFallbackLabel(cleanSub) : '');

  return {
    exam,
    sub: cleanSub,
    title: cleanSub ? (subLabel || catName) : catName,
    subtitle: cleanSub ? `${catName} · ${subLabel}` : catName,
    icon: (subMeta && subMeta.icon) || categoryIcons[exam] || '📝',
    visitedAt
  };
}

function getRecentTests() {
  try {
    const raw = localStorage.getItem(RECENT_TESTS_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(parsed)) return [];
    const seen = new Set();
    const normalized = [];
    for (const item of parsed) {
      if (!item || !item.exam) continue;
      const entry = buildRecentExamEntry(item.exam, item.sub || null, item.visitedAt || Date.now());
      if (!entry) continue;
      const key = `${entry.exam}::${entry.sub || ''}`;
      if (seen.has(key)) continue;
      seen.add(key);
      normalized.push(entry);
    }
    return normalized;
  } catch (e) {
    return [];
  }
}

function saveRecentTests(items) {
  try {
    localStorage.setItem(RECENT_TESTS_KEY, JSON.stringify(items.slice(0, MAX_RECENT_TESTS)));
  } catch (e) {
    console.warn('Could not save recent tests:', e);
  }
}

function recordRecentVisit({ exam, sub = null } = {}) {
  const entry = buildRecentExamEntry(exam, sub);
  if (!entry) return;

  const existing = getRecentTests();
  const filtered = existing.filter(item => {
    if (item.exam === entry.exam && (item.sub || null) === entry.sub) {
      return false;
    }
    // Upgrade a shallow Banking visit when a specific banking exam (e.g. RRB Clerk) is selected
    if (entry.sub && item.exam === entry.exam && !item.sub) {
      return false;
    }
    return true;
  });

  filtered.unshift(entry);
  saveRecentTests(filtered);
  renderRecentTests();
}

function openRecentTest(item) {
  if (!item || !item.exam) return;
  selectedCategory = item.exam;
  selectedSubCategory = item.sub || '';

  if (item.sub) {
    selectCategory(item.exam, null, { skipRecent: true });
    selectSubCategory(item.sub);
  } else {
    selectCategory(item.exam, null);
  }
}

function renderRecentTests() {
  const grid = document.getElementById('recent-tests-grid');
  const clearBtn = document.getElementById('recent-clear-btn');
  if (!grid) return;

  const savedItems = getRecentTests();
  const hasSaved = savedItems.length > 0;
  const items = hasSaved ? savedItems : DEFAULT_RECENT_TESTS;

  grid.innerHTML = '';
  if (clearBtn) clearBtn.classList.toggle('hidden', !hasSaved);

  items.slice(0, MAX_RECENT_TESTS).forEach(item => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'recent-test-item';
    btn.title = item.subtitle ? `${item.title} (${item.subtitle})` : item.title;

    const iconSpan = document.createElement('span');
    iconSpan.className = 'recent-test-icon';
    iconSpan.textContent = item.icon || categoryIcons[item.exam] || '📝';

    const titleSpan = document.createElement('span');
    titleSpan.className = 'recent-test-title';
    titleSpan.textContent = item.title || categoryNames[item.exam] || item.exam;

    btn.appendChild(iconSpan);
    btn.appendChild(titleSpan);
    btn.addEventListener('click', () => openRecentTest(item));
    grid.appendChild(btn);
  });
}

// ── DOM Refs ─────────────────────────────────────────
const startScreen = document.getElementById('start-screen');
const subScreen = document.getElementById('sub-category-screen');
const instructionsScreen = document.getElementById('instructions-screen');
const quizScreen = document.getElementById('quiz-screen');
const resultScreen = document.getElementById('result-screen');
let timerDisplay = null;
let timerBadge = null;
let questionText = null;
let questionImage = null;
let optionsList = null;
let nextBtn = null;
const questionsChip = document.getElementById('questions-chip');
const subExamBadge = document.getElementById('sub-exam-badge');
let paletteGrid = null;

// ── Auth-Gated Dynamic CBT Interface Mounting ─────────
// Keep the CBT exam DOM unmounted until the visitor is authenticated.
const CBT_INSTRUCTIONS_HTML = `
  <div class="cbt-exam-bar cbt-inst-bar">
    <div class="cbt-bar-left">
      <button type="button" class="back-btn cbt-exit-btn" onclick="cancelInstructionsScreen()" aria-label="Go back to test selection">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
          <line x1="19" y1="12" x2="5" y2="12"></line>
          <polyline points="12 19 5 12 12 5"></polyline>
        </svg>
        Back
      </button>
      <div class="cbt-title-group">
        <span class="cbt-exam-name" id="inst-exam-title">Instructions</span>
        <span class="cbt-exam-sub" id="inst-test-subtitle">Read all instructions carefully before beginning the test</span>
      </div>
    </div>

    <div class="cbt-bar-right">
      <div class="inst-stepper" role="tablist" aria-label="Instruction Steps">
        <button type="button" class="inst-step-pill active" id="inst-tab-1" onclick="setInstructionStep(1)">1. General Instructions</button>
        <button type="button" class="inst-step-pill" id="inst-tab-2" onclick="setInstructionStep(2)">2. Pattern &amp; Declaration</button>
      </div>
      <span class="exam-badge" id="inst-exam-badge">CBT EXAM</span>
    </div>
  </div>

  <div class="cbt-inst-layout">
    <div class="cbt-inst-main">
      <div class="cbt-inst-scroll" id="inst-step-1">
        <div class="inst-banner-strip">
          <span class="inst-banner-heading">Please read the instructions carefully</span>
          <div class="inst-summary-chips">
            <span class="inst-chip"><strong>Questions:</strong> <span id="inst-total-q">0</span></span>
            <span class="inst-chip"><strong>Max Marks:</strong> <span id="inst-total-marks">0</span></span>
            <span class="inst-chip"><strong>Duration:</strong> <span id="inst-total-time">0 mins</span></span>
            <span class="inst-chip"><strong>Marking:</strong> <span id="inst-marking-scheme">+1 / −0.25</span></span>
          </div>
        </div>

        <div class="inst-official-block">
          <h3 class="inst-section-heading">General Instructions:</h3>
          <ol class="inst-official-list">
            <li>
              <strong>Total Duration &amp; Countdown Timer:</strong> The clock will be set at the server. The countdown timer in the top-right corner displays the remaining time available for you to complete the examination. When the timer reaches zero, the examination/section will submit automatically without further action.
            </li>
            <li>
              <strong>Question Palette Symbols:</strong> The Question Palette displayed on the right side of the screen shows the status of each question using one of the following symbols:
              <div class="inst-symbol-table">
                <div class="inst-symbol-row">
                  <span class="legend-dot gray inst-sample-dot">1</span>
                  <span>You have <strong>not visited</strong> the question yet.</span>
                </div>
                <div class="inst-symbol-row">
                  <span class="legend-dot red inst-sample-dot">2</span>
                  <span>You have <strong>not answered</strong> the question (visited, no option saved).</span>
                </div>
                <div class="inst-symbol-row">
                  <span class="legend-dot green inst-sample-dot">3</span>
                  <span>You have <strong>answered</strong> the question.</span>
                </div>
                <div class="inst-symbol-row">
                  <span class="legend-dot yellow inst-sample-dot">4</span>
                  <span>You have <strong>NOT answered</strong> the question, but have <strong>marked it for review</strong>.</span>
                </div>
                <div class="inst-symbol-row">
                  <span class="legend-dot yellow-green inst-sample-dot">5</span>
                  <span>The question is <strong>Answered &amp; Marked for Review</strong> — it <strong>will be considered</strong> for final evaluation.</span>
                </div>
              </div>
            </li>
            <li>
              <strong>Navigating to a Question:</strong>
              <ul class="inst-sub-list">
                <li>Click on any question number in the Question Palette at the right to go directly to that numbered question.</li>
                <li>Click on <strong>Save &amp; Next →</strong> to save your answer for the current question and proceed to the next question.</li>
                <li>Click on <strong>Mark for Review &amp; Next</strong> to flag the current question for review and proceed to the next question.</li>
              </ul>
            </li>
            <li>
              <strong>Answering &amp; Changing a Response:</strong> To select your answer, click on one of the option buttons. To deselect a chosen answer, click on the <strong>Clear Response</strong> button. Always click <strong>Save &amp; Next</strong> or <strong>Mark for Review &amp; Next</strong> after choosing your option.
            </li>
            <li>
              <strong>Navigating through Sections:</strong> <span id="inst-section-rule">Sections are timed individually; once a timed section ends or is submitted, you cannot return to it.</span>
            </li>
          </ol>
        </div>
      </div>

      <div class="cbt-inst-scroll hidden" id="inst-step-2">
        <div class="inst-banner-strip">
          <span class="inst-banner-heading">Other Important Instructions &amp; Paper Pattern</span>
          <span class="inst-banner-note">Verify the section-wise questions, marking scheme, and select your default language.</span>
        </div>

        <div class="inst-table-wrap">
          <table class="inst-table">
            <thead>
              <tr>
                <th>Section / Subject</th>
                <th>Questions</th>
                <th>Max Marks</th>
                <th>Duration</th>
              </tr>
            </thead>
            <tbody id="inst-sections-tbody"></tbody>
          </table>
        </div>

        <div class="inst-controls-panel">
          <div class="inst-control-row hidden" id="inst-timer-mode-row">
            <label class="inst-control-label" for="inst-timer-mode-select">Exam Timer Mode:</label>
            <select id="inst-timer-mode-select" class="lang-select">
              <option value="sectional">Sectional Timer (15 min / section)</option>
              <option value="overall">Overall Timer (60 min total)</option>
            </select>
          </div>

          <div class="inst-control-row">
            <div>
              <label class="inst-control-label" for="inst-lang-select">Choose Your Default Language:</label>
              <p class="inst-lang-note">Please note all questions will appear in your default language. You can also toggle language live during the test where translations are available.</p>
            </div>
            <select id="inst-lang-select" class="lang-select">
              <option value="en">English</option>
              <option value="hi" id="inst-hindi-option">हिन्दी (Hindi)</option>
              <option value="as" id="inst-assamese-option">অসমীয়া (Assamese)</option>
              <option value="bn" id="inst-bengali-option">বাংলা (Bengali)</option>
              <option value="brx" id="inst-bodo-option">बड़ो (Bodo)</option>
            </select>
          </div>

          <label class="inst-declaration">
            <input type="checkbox" id="inst-agree-checkbox" />
            <span>I have read and understood the instructions. All computer hardware allotted to me are in proper working condition for this CBT simulation. I declare that I will follow exam discipline and am ready to begin the timed test now.</span>
          </label>
        </div>
      </div>

      <div class="cbt-inst-footer" id="inst-footer-step-1">
        <button type="button" class="back-select-btn" onclick="cancelInstructionsScreen()">← Back to Tests</button>
        <button type="button" class="next-btn" onclick="nextInstructionStep()">Next →</button>
      </div>

      <div class="cbt-inst-footer hidden" id="inst-footer-step-2">
        <button type="button" class="back-select-btn" onclick="prevInstructionStep()">← Previous</button>
        <button type="button" class="next-btn inst-begin-btn" id="inst-begin-btn" onclick="beginExamSession()" disabled>
          I am ready to begin →
        </button>
      </div>
    </div>

    <aside class="cbt-inst-sidebar" aria-label="Candidate Summary">
      <div class="inst-profile-card">
        <div class="inst-avatar-wrap">
          <img id="inst-candidate-avatar" class="inst-candidate-avatar" src="" alt="Candidate" />
          <div id="inst-candidate-avatar-fallback" class="inst-avatar-fallback">👤</div>
        </div>
        <div class="inst-candidate-details">
          <span class="inst-cand-label">Candidate Name</span>
          <span class="inst-cand-name" id="inst-candidate-name">Guest Candidate</span>
          <span class="inst-cand-system">System: CBT-SIM-01</span>
        </div>
      </div>

      <div class="inst-glance-card">
        <div class="inst-glance-title">Exam At a Glance</div>
        <div class="inst-glance-row">
          <span>Total Questions</span>
          <strong id="inst-side-q">0</strong>
        </div>
        <div class="inst-glance-row">
          <span>Maximum Marks</span>
          <strong id="inst-side-marks">0</strong>
        </div>
        <div class="inst-glance-row">
          <span>Total Duration</span>
          <strong id="inst-side-time">0 mins</strong>
        </div>
        <div class="inst-glance-row">
          <span>Status</span>
          <strong class="inst-ready-tag">Ready to Attempt</strong>
        </div>
      </div>
    </aside>
  </div>
`;

const CBT_QUIZ_HTML = `
  <div class="cbt-exam-bar">
    <div class="cbt-bar-left">
      <button class="back-btn cbt-exit-btn" onclick="confirmExitQuiz()">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
          <line x1="19" y1="12" x2="5" y2="12"></line>
          <polyline points="12 19 5 12 12 5"></polyline>
        </svg>
        Exit
      </button>
      <div class="cbt-title-group">
        <span class="cbt-exam-name" id="cbt-exam-title">Mock Test</span>
        <span class="cbt-exam-sub" id="cbt-exam-subtitle">Live CBT Simulator</span>
      </div>
    </div>

    <div class="cbt-bar-right">
      <button type="button" class="cbt-tool-btn" onclick="openQuestionPaperModal()" title="View full question paper">
        📄 <span class="hide-xs">Question Paper</span>
      </button>
      <button type="button" class="cbt-tool-btn" onclick="openInstructionsModal()" title="View exam instructions">
        ℹ️ <span class="hide-xs">Instructions</span>
      </button>
      <div class="timer-badge" id="timer-badge">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
          <circle cx="12" cy="12" r="10" />
          <path d="M12 6v6l4 2" />
        </svg>
        <span id="timer-display">15:00</span>
      </div>
      <button type="button" class="cbt-tool-btn cbt-fs-btn" id="cbt-fullscreen-btn" onclick="toggleExamFullscreen()" title="Toggle Fullscreen">
        ⛶
      </button>
      <button type="button" class="palette-toggle-btn" onclick="document.querySelector('.quiz-sidebar').classList.toggle('show-mobile')" title="Toggle Palette">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <rect x="3" y="3" width="7" height="7"></rect>
          <rect x="14" y="3" width="7" height="7"></rect>
          <rect x="14" y="14" width="7" height="7"></rect>
          <rect x="3" y="14" width="7" height="7"></rect>
        </svg>
      </button>
    </div>
  </div>

  <div id="section-tabs-container" class="section-tabs-container"></div>

  <div class="cbt-utility-strip" id="cbt-utility-strip">
    <span class="cbt-qtype-label">Question Type: Multiple Choice Question</span>
    <div class="cbt-utility-right">
      <div class="cbt-font-controls" id="cbt-font-controls" aria-label="Text Size">
        <span class="cbt-util-caption hide-xs">Text Size:</span>
        <button type="button" class="cbt-font-btn" data-scale="0.9" onclick="adjustQuestionFontSize(0.9)" title="Decrease text size">A-</button>
        <button type="button" class="cbt-font-btn active" data-scale="1" onclick="adjustQuestionFontSize(1)" title="Default text size">A</button>
        <button type="button" class="cbt-font-btn" data-scale="1.15" onclick="adjustQuestionFontSize(1.15)" title="Increase text size">A+</button>
      </div>
      <div class="cbt-viewin-wrap">
        <label class="cbt-util-caption" for="live-lang-toggle">View in:</label>
        <select id="live-lang-toggle" onchange="toggleLanguage(this.value)" title="Toggle test language">
          <option value="en">English</option>
          <option value="en_hi" id="live-bilingual-option">English + हिन्दी</option>
          <option value="hi" id="live-hindi-option">हिन्दी</option>
          <option value="as" id="live-assamese-option">অসমীয়া</option>
          <option value="bn" id="live-bengali-option">বাংলা</option>
          <option value="brx" id="live-bodo-option">बड़ो</option>
        </select>
      </div>
    </div>
  </div>

  <div class="quiz-layout">
    <div class="quiz-main-content">
      <div class="cbt-split-body" id="cbt-split-body">
        <div class="cbt-passage-pane hidden" id="question-passage-pane">
          <p class="cbt-passage-text" id="question-passage-text"></p>
          <img id="question-passage-image" class="question-image" src="" loading="lazy" decoding="async" alt="Passage illustration" />
        </div>

        <div class="cbt-question-scroll" id="question-main-pane">
          <p class="question-text" id="question-text"></p>
          <p class="question-bilingual-text hidden" id="question-bilingual-text"></p>
          <img id="question-image" class="question-image" src="" loading="lazy" decoding="async" alt="Question illustration" />
          <div class="options-list" id="options-list"></div>
        </div>
      </div>

      <div class="quiz-action-buttons cbt-action-footer">
        <div class="cbt-action-left">
          <button class="review-btn" id="review-btn">Mark for Review &amp; Next</button>
          <button type="button" class="clear-btn" id="clear-btn" onclick="clearResponse()">Clear Response</button>
        </div>
        <div class="cbt-action-right">
          <button class="prev-btn quiz-nav-btn" id="prev-question-btn" title="Go to previous question" onclick="handlePrevClick()">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" class="quiz-nav-icon">
              <line x1="19" y1="12" x2="5" y2="12"></line>
              <polyline points="12 19 5 12 12 5"></polyline>
            </svg>
            <span class="cbt-prev-label">Back</span>
          </button>
          <button class="next-btn save-next-btn" id="next-btn">Save &amp; Next →</button>
        </div>
      </div>
    </div>

    <div class="cbt-right-column">
      <div class="quiz-sidebar">
        <div class="cbt-candidate-strip">
          <img id="cbt-candidate-avatar" class="cbt-candidate-avatar" src="" alt="Candidate" />
          <div class="cbt-candidate-meta">
            <span class="cbt-candidate-name" id="cbt-candidate-name">Candidate</span>
            <span class="cbt-candidate-sub">Active CBT Session</span>
          </div>
          <button class="palette-close-btn" onclick="document.querySelector('.quiz-sidebar').classList.remove('show-mobile')" title="Close Palette">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" class="palette-close-icon">
              <line x1="18" y1="6" x2="6" y2="18"></line>
              <line x1="6" y1="6" x2="18" y2="18"></line>
            </svg>
          </button>
        </div>

        <div class="palette-legend cbt-palette-legend">
          <div class="legend-item">
            <span class="legend-dot green"></span>
            <span><strong id="cnt-answered">0</strong> Answered</span>
          </div>
          <div class="legend-item">
            <span class="legend-dot red"></span>
            <span><strong id="cnt-skipped">0</strong> Not Answered</span>
          </div>
          <div class="legend-item">
            <span class="legend-dot gray"></span>
            <span><strong id="cnt-not-visited">0</strong> Not Visited</span>
          </div>
          <div class="legend-item">
            <span class="legend-dot yellow"></span>
            <span><strong id="cnt-review">0</strong> Marked</span>
          </div>
          <div class="legend-item legend-item-full">
            <span class="legend-dot yellow-green"></span>
            <span><strong id="cnt-review-answered">0</strong> Answered &amp; Marked</span>
          </div>
        </div>

        <h3 class="sidebar-title">
          <span id="sidebar-subject-title">SUBJECT: REASONING</span>
        </h3>

        <div class="cbt-choose-label hidden" id="cbt-choose-label">Choose a Question</div>

        <div class="palette-grid" id="palette-grid"></div>

        <div class="cbt-sidebar-footer">
          <button type="button" class="cbt-sidebar-section-btn hidden" id="mobile-submit-section-btn" onclick="handleSidebarSubmitSection()">Submit Section</button>
          <button type="button" class="cbt-sidebar-paper-btn" onclick="openQuestionPaperModal()">📄 Question Paper</button>
          <button type="button" class="cbt-sidebar-submit-btn" onclick="openSubmitSummaryModal()">Submit Test</button>
        </div>
      </div>

      <div class="cbt-submit-dock hidden" id="cbt-submit-dock">
        <button type="button" class="cbt-sidebar-section-btn hidden" id="sidebar-submit-section-btn" onclick="handleSidebarSubmitSection()">Submit Section</button>
        <button type="button" class="cbt-sidebar-submit-btn" id="banking-submit-test-btn" onclick="openSubmitSummaryModal()">Submit Test</button>
      </div>
    </div>
  </div>
`;

const CBT_SUBMIT_MODAL_HTML = `
  <div class="cbt-modal-card">
    <div class="cbt-modal-header">
      <h3 id="submit-modal-title">Exam Submission Summary</h3>
      <button type="button" class="cbt-modal-close" onclick="closeSubmitSummaryModal()" aria-label="Close">✕</button>
    </div>
    <p class="cbt-modal-sub" id="submit-modal-subtitle">Review your response summary before final submission. Once submitted, you cannot change answers.</p>
    <div class="inst-table-wrap">
      <table class="inst-table cbt-summary-table">
        <thead>
          <tr>
            <th>Section</th>
            <th>Total</th>
            <th>Answered</th>
            <th>Not Ans</th>
            <th>Marked</th>
            <th>Not Visited</th>
          </tr>
        </thead>
        <tbody id="submit-summary-tbody"></tbody>
      </table>
    </div>
    <div class="cbt-modal-actions">
      <button type="button" class="back-select-btn" onclick="closeSubmitSummaryModal()">Return to Test</button>
      <button type="button" class="next-btn" id="confirm-submit-btn" onclick="confirmFinalSubmit()">Confirm &amp; Submit</button>
    </div>
  </div>
`;

const CBT_TRANSITION_MODAL_HTML = `
  <div class="cbt-modal-card cbt-modal-compact">
    <div class="cbt-modal-header">
      <h3>Proceed to Next Section?</h3>
      <button type="button" class="cbt-modal-close" onclick="closeSectionTransitionModal()" aria-label="Close">✕</button>
    </div>
    <p class="cbt-modal-sub" id="section-transition-desc">Once you move to the next section, you cannot return to the current timed section.</p>
    <div class="cbt-transition-stats" id="section-transition-stats"></div>
    <div class="cbt-modal-actions">
      <button type="button" class="back-select-btn" onclick="closeSectionTransitionModal()">Stay Here</button>
      <button type="button" class="next-btn" onclick="confirmMoveToNextSection()">Proceed to Next Section →</button>
    </div>
  </div>
`;

const CBT_PAPER_MODAL_HTML = `
  <div class="cbt-modal-card cbt-paper-modal">
    <div class="cbt-modal-header">
      <h3 id="paper-modal-title">Question Paper</h3>
      <button type="button" class="cbt-modal-close" onclick="closeQuestionPaperModal()" aria-label="Close">✕</button>
    </div>
    <div class="cbt-paper-body" id="question-paper-body"></div>
    <div class="cbt-modal-actions">
      <button type="button" class="next-btn" onclick="closeQuestionPaperModal()">Back to Test</button>
    </div>
  </div>
`;

function refreshCbtDomRefs() {
  timerDisplay = document.getElementById('timer-display');
  timerBadge = document.getElementById('timer-badge');
  questionText = document.getElementById('question-text');
  questionImage = document.getElementById('question-image');
  optionsList = document.getElementById('options-list');
  nextBtn = document.getElementById('next-btn');
  paletteGrid = document.getElementById('palette-grid');

  if (nextBtn && nextBtn.dataset.bound !== '1') {
    nextBtn.dataset.bound = '1';
    nextBtn.addEventListener('click', handleNextClick);
  }
  const reviewBtnEl = document.getElementById('review-btn');
  if (reviewBtnEl && reviewBtnEl.dataset.bound !== '1') {
    reviewBtnEl.dataset.bound = '1';
    reviewBtnEl.addEventListener('click', handleReviewClick);
  }
}

function ensureCbtDomMounted() {
  if (!currentUser && !offlineGuestSession) return false;

  const submitModalEl = document.getElementById('submit-summary-modal');
  const transitionModalEl = document.getElementById('section-transition-modal');
  const paperModalEl = document.getElementById('question-paper-modal');

  if (instructionsScreen && !instructionsScreen.children.length) {
    instructionsScreen.innerHTML = CBT_INSTRUCTIONS_HTML;
  }
  if (quizScreen && !quizScreen.children.length) {
    quizScreen.innerHTML = CBT_QUIZ_HTML;
  }
  if (submitModalEl && !submitModalEl.children.length) {
    submitModalEl.innerHTML = CBT_SUBMIT_MODAL_HTML;
  }
  if (transitionModalEl && !transitionModalEl.children.length) {
    transitionModalEl.innerHTML = CBT_TRANSITION_MODAL_HTML;
  }
  if (paperModalEl && !paperModalEl.children.length) {
    paperModalEl.innerHTML = CBT_PAPER_MODAL_HTML;
  }

  refreshCbtDomRefs();
  return true;
}

function unmountCbtDom() {
  if (timerInterval) {
    clearInterval(timerInterval);
    timerInterval = null;
  }
  exitCbtWorkstationMode();

  if (instructionsScreen) {
    instructionsScreen.classList.add('hidden');
    instructionsScreen.innerHTML = '';
  }
  if (quizScreen) {
    quizScreen.classList.add('hidden');
    quizScreen.innerHTML = '';
  }
  ['submit-summary-modal', 'section-transition-modal', 'question-paper-modal'].forEach(id => {
    const el = document.getElementById(id);
    if (el) {
      el.classList.add('hidden');
      el.innerHTML = '';
    }
  });

  if (typeof LANGUAGE_SELECT_CACHE !== 'undefined') {
    LANGUAGE_SELECT_CACHE.delete('inst-lang-select');
    LANGUAGE_SELECT_CACHE.delete('live-lang-toggle');
  }

  timerDisplay = null;
  timerBadge = null;
  questionText = null;
  questionImage = null;
  optionsList = null;
  nextBtn = null;
  paletteGrid = null;
}

// Test selection screen DOM references
const testSelectionScreen = document.getElementById('test-selection-screen');
const testSelectionExamBadge = document.getElementById('test-selection-exam-badge');
const resultExamBadge = document.getElementById('result-exam-badge');

// Map UI subCategory values to Firestore DB subCategory values
const dbSubCategoryMap = {
  'full_mock': 'full_mock',
  'subject_wise': 'subject_wise',
  'previous_year': 'previous_year',
  'speed_booster': 'speed_boost',
  'speed_boost': 'speed_boost'
};

const OPTION_LABELS = ['A', 'B', 'C', 'D', 'E'];
const OPTION_KEYS = ['a', 'b', 'c', 'd', 'e'];

function buildOptionLangMap(data, prefix) {
  return {
    en: data[`${prefix}_en`] || '',
    hi: data[`${prefix}_hi`] || data[prefix] || '',
    as: data[`${prefix}_as`] || '',
    bn: data[`${prefix}_bn`] || '',
    brx: data[`${prefix}_brx`] || ''
  };
}

const IMAGE_REPO_BASE = 'https://raw.githubusercontent.com/Dead-EYE1/SSC-IMAGES/main/';

function resolveMediaUrl(val) {
  if (!val) return '';
  const trimmed = String(val).trim();
  if (!trimmed) return '';
  if (/^(https?:\/\/|\/|data:)/i.test(trimmed)) return trimmed;
  return IMAGE_REPO_BASE + trimmed.replace(/^\/+/, '');
}

function hasOptionContent(optMap, imgUrl) {
  if (imgUrl && String(imgUrl).trim() !== '') return true;
  return Object.values(optMap).some(v => v !== undefined && v !== null && String(v).trim() !== '');
}

function buildQuestionObj(docSnap, rawSec) {
  const data = docSnap.data();
  const options = [
    buildOptionLangMap(data, 'a'),
    buildOptionLangMap(data, 'b'),
    buildOptionLangMap(data, 'c'),
    buildOptionLangMap(data, 'd')
  ];
  const optionImages = [
    resolveMediaUrl(data.a_imageUrl),
    resolveMediaUrl(data.b_imageUrl),
    resolveMediaUrl(data.c_imageUrl),
    resolveMediaUrl(data.d_imageUrl)
  ];

  const optE = buildOptionLangMap(data, 'e');
  const optEImg = resolveMediaUrl(data.e_imageUrl);
  if (hasOptionContent(optE, optEImg)) {
    options.push(optE);
    optionImages.push(optEImg);
  }

  return {
    id: docSnap.id,
    section: rawSec,
    imageUrl: resolveMediaUrl(data.imageUrl),
    passage: {
      en: data.passage_en || data.directions_en || data.direction_en || (typeof data.passage === 'string' ? data.passage : '') || '',
      hi: data.passage_hi || data.directions_hi || data.direction_hi || (typeof data.direction === 'string' ? data.direction : '') || '',
      as: data.passage_as || '',
      bn: data.passage_bn || '',
      brx: data.passage_brx || ''
    },
    question: {
      en: data.questionText_en || (typeof data.question === 'string' ? data.question : '') || '',
      hi: data.questionText_hi || data.questionText || '',
      as: data.questionText_as || '',
      bn: data.questionText_bn || '',
      brx: data.questionText_brx || ''
    },
    options,
    optionImages,
    answer: data.correct,
    positiveMarks: (data.positiveMarks != null && Number.isFinite(Number(data.positiveMarks)))
      ? Number(data.positiveMarks)
      : ((data.marks != null && Number.isFinite(Number(data.marks))) ? Number(data.marks) : null),
    negativeMarks: (data.negativeMarks != null && Number.isFinite(Number(data.negativeMarks)))
      ? Math.abs(Number(data.negativeMarks))
      : ((data.wrongPenalty != null && Number.isFinite(Number(data.wrongPenalty))) ? Math.abs(Number(data.wrongPenalty)) : null),
    explanation: {
      en: data.explanation_en || '',
      hi: data.explanation_hi || data.explanation || '',
      as: data.explanation_as || '',
      bn: data.explanation_bn || '',
      brx: data.explanation_brx || ''
    },
    explanationImageUrl: resolveMediaUrl(data.expUrl || data.explanationImageUrl || data.explanation_imageUrl),
    explanationImages: {
      en: resolveMediaUrl(data.expUrl_en || data.explanationImageUrl_en || data.explanation_imageUrl_en),
      hi: resolveMediaUrl(data.expUrl_hi || data.explanationImageUrl_hi || data.explanation_imageUrl_hi),
      as: resolveMediaUrl(data.expUrl_as || data.explanationImageUrl_as || data.explanation_imageUrl_as),
      bn: resolveMediaUrl(data.expUrl_bn || data.explanationImageUrl_bn || data.explanation_imageUrl_bn),
      brx: resolveMediaUrl(data.expUrl_brx || data.explanationImageUrl_brx || data.explanation_imageUrl_brx)
    }
  };
}

// ── Fetch & Sort Sectional Questions ─────────────────
// ── Fetch Questions & Open Instructions / Saved Result ──
async function fetchQuestions(category, subCategory, testId, testLang = 'en', options = {}) {
  const authed = await ensureAuthenticatedForTest(
    () => fetchQuestions(category, subCategory, testId, testLang, options),
    'Sign in with Google or your NJ Hub account to start this mock test.',
    { exam: category, sub: subCategory, testId }
  );
  if (!authed) return;
  ensureCbtDomMounted();

  // Update the URL to allow resuming on refresh
  pushUrlState(category, subCategory, testId);

  selectedTestId = testId || '';
  if (options.testMeta) selectedTestMeta = options.testMeta;
  else if (!options.keepTestMeta) selectedTestMeta = null;
  if (options.testName) selectedTestTitle = options.testName;
  else if (options.testMeta && options.testMeta.testName) selectedTestTitle = options.testMeta.testName;
  else if (!selectedTestTitle) selectedTestTitle = '';
  if (!options.keepTimingMode) {
    const structCfg = getExamStructureConfig(category, subCategory, selectedTestMeta);
    timingMode = structCfg.timingMode;
    customOverallDurationSeconds = null;
  }
  recordRecentVisit({ exam: category, sub: subCategory });
  showGlobalLoader('Preparing questions...', fetchQuestions, category, subCategory, testId, testLang, options);
  try {
    selectedMockTestLanguage = testLang;

    // Check offline pack first so offline launches are instant and resilient
    const offlineRecord = await offlineStore.getDownloadedTest(category, subCategory, testId);
    if (!selectedTestMeta && offlineRecord?.testMeta) {
      selectedTestMeta = offlineStore.hydrateSerializedValue(offlineRecord.testMeta);
      if (!selectedTestTitle && offlineRecord.testName) selectedTestTitle = offlineRecord.testName;
    }

    // Dynamically populate SECTION_ORDER so both English & Hindi sections can load before instruction-screen language pick
    const activeStage = detectTestStage(selectedTestMeta || selectedTestTitle || selectedTestId, category, subCategory);
    if (category === 'weekly_quiz') {
      // Weekly quiz: single subject per test
      SECTION_ORDER = [normalizeQuestionSection(subCategory || 'gk')];
    } else if (category === 'assam_police') {
      SECTION_ORDER = ['reasoning', 'gk', 'quant', 'english', 'general', 'assamese', 'bengali', 'bodo'];
    } else if (category === 'banking') {
      SECTION_ORDER = activeStage === 'stage2'
        ? ['reasoning', 'computer', 'gk', 'english', 'hindi', 'quant']
        : ['reasoning', 'quant', 'gk', 'english', 'hindi', 'computer'];
    } else if ((category === 'ssc_cgl' || category === 'ssc_chsl') && activeStage === 'stage2') {
      SECTION_ORDER = ['quant', 'reasoning', 'english', 'gk', 'computer'];
    } else {
      SECTION_ORDER = ['reasoning', 'gk', 'quant', 'english', 'hindi', 'computer'];
    }

    const dbSubCategory = dbSubCategoryMap[subCategory] || subCategory;
    let questionDocs = [];
    let loadedFromOffline = false;

    if (!nativeBridge.isNetworkOnline()) {
      if (offlineRecord && Array.isArray(offlineRecord.questions) && offlineRecord.questions.length > 0) {
        loadedFromOffline = true;
        questionDocs = offlineRecord.questions.map((item) => ({
          id: item.id,
          data: () => offlineStore.applyCachedMediaToQuestionData(
            offlineStore.hydrateSerializedValue(item.data),
            offlineRecord.mediaCache,
            resolveMediaUrl
          )
        }));
      } else {
        hideGlobalLoader();
        if (testSelectionScreen) testSelectionScreen.classList.remove('hidden');
        showToast('This test is not saved offline. Connect to internet and tap "Save Offline" first.', 'warning');
        return;
      }
    } else {
      try {
        const q = query(
          collection(db, 'questions'),
          where('exam', '==', category),
          where('subCategory', '==', dbSubCategory),
          where('testId', '==', testId)
        );
        const snapshot = await getDocs(q);
        questionDocs = snapshot.docs;
      } catch (netErr) {
        if (offlineRecord && Array.isArray(offlineRecord.questions) && offlineRecord.questions.length > 0) {
          loadedFromOffline = true;
          questionDocs = offlineRecord.questions.map((item) => ({
            id: item.id,
            data: () => offlineStore.applyCachedMediaToQuestionData(
              offlineStore.hydrateSerializedValue(item.data),
              offlineRecord.mediaCache,
              resolveMediaUrl
            )
          }));
          showToast('Network unreachable — loaded saved offline copy.', 'info');
        } else {
          throw netErr;
        }
      }
    }

    if (questionDocs.length === 0) {
      hideGlobalLoader();
      if (testSelectionScreen) testSelectionScreen.classList.remove('hidden');
      showToast(`No questions available in category "${categoryNames[category] || category}" for ${subCategory.replace('_', ' ')} (${testId}).`, 'warning');
      return;
    }

    // Initialize empty arrays dynamically based on SECTION_ORDER
    allQuestionsBySection = {};
    SECTION_ORDER.forEach(sec => {
      allQuestionsBySection[sec] = [];
    });

    questionDocs.forEach(doc => {
      const data = doc.data();
      // For weekly_quiz, section = subCategory (they're the same subject)
      const rawSec = category === 'weekly_quiz'
        ? normalizeQuestionSection(subCategory || 'gk')
        : normalizeQuestionSection(data.section || 'reasoning');

      const questionObj = buildQuestionObj(doc, rawSec);

      if (allQuestionsBySection[questionObj.section]) {
        allQuestionsBySection[questionObj.section].push(questionObj);
      }
    });

    // ── Filter: hide questions that have no text and no image across all languages ──
    // For Assamese, fall back to English if no Assamese text exists (don't filter out)
    SECTION_ORDER.forEach(sec => {
      allQuestionsBySection[sec] = allQuestionsBySection[sec].filter(q => {
        let applyLang = selectedMockTestLanguage;
        if (q.section === 'hindi') applyLang = 'hi';
        if (q.section === 'english') applyLang = 'en';

        // Build fallback chain: selected lang → 'en' → 'hi'
        const questionLangText = typeof q.question === 'object'
          ? (q.question[applyLang] || q.question['en'] || q.question['hi'] || q.question['as'] || q.question['bn'] || q.question['brx'] || '')
          : (q.question || '');
        const hasText = questionLangText && questionLangText.trim().length > 0;
        const hasImage = q.imageUrl && q.imageUrl.trim().length > 0;
        return hasText || hasImage;
      });

      // ✨ THE MAGIC FRONTEND SORT ✨
      // This forces JavaScript to treat the numbers in the IDs naturally (q1 -> q2 -> q10)
      allQuestionsBySection[sec].sort((a, b) => {
        return a.id.localeCompare(b.id, undefined, { numeric: true, sensitivity: 'base' });
      });
    });



    // Check if we have any questions across all arrays
    const totalFetched = Object.values(allQuestionsBySection).reduce((a, b) => a + b.length, 0);
    if (totalFetched === 0) {
      hideGlobalLoader();
      if (testSelectionScreen) testSelectionScreen.classList.remove('hidden');
      showToast(`No questions available in category "${categoryNames[category] || category}".`, 'warning');
      return;
    }

    // Remove empty sections and retain full loaded list for instruction-screen language pick
    loadedSectionOrder = SECTION_ORDER.filter(sec => allQuestionsBySection[sec] && allQuestionsBySection[sec].length > 0);
    selectedCategory = category;
    selectedSubCategory = subCategory;
    selectedTestId = testId || '';

    const savedSession = (!options.forceFreshStart) ? getMatchingActiveExamSession(category, subCategory, testId) : null;
    if (savedSession && savedSession.lang && isLanguageAllowedForCategory(savedSession.lang, category)) {
      selectedMockTestLanguage = savedSession.lang;
    }

    applySectionOrderForLanguage(selectedMockTestLanguage);

    activeSectionIndex = 0;
    currentIndex = 0;
    completedSections = new Set();
    initializeQuizState();

    if (savedSession) {
      if (savedSession.timingMode === 'overall' || savedSession.timingMode === 'sectional' || savedSession.timingMode === 'session') {
        timingMode = savedSession.timingMode;
      }
      if ('customOverallDurationSeconds' in savedSession) {
        customOverallDurationSeconds = savedSession.customOverallDurationSeconds;
      }
      if (Array.isArray(savedSession.completedSections)) {
        completedSections = new Set(savedSession.completedSections);
      }
      if (Number.isInteger(savedSession.activeSectionIndex) && savedSession.activeSectionIndex >= 0 && savedSession.activeSectionIndex < SECTION_ORDER.length) {
        activeSectionIndex = savedSession.activeSectionIndex;
      }
      const activeSecList = allQuestionsBySection[SECTION_ORDER[activeSectionIndex]] || [];
      if (Number.isInteger(savedSession.currentIndex) && savedSession.currentIndex >= 0 && savedSession.currentIndex < activeSecList.length) {
        currentIndex = savedSession.currentIndex;
      }
      if (savedSession.timeSpentPerQuestion && typeof savedSession.timeSpentPerQuestion === 'object') {
        SECTION_ORDER.forEach(secKey => {
          const savedArr = savedSession.timeSpentPerQuestion[secKey];
          if (Array.isArray(savedArr) && savedArr.length === allQuestionsBySection[secKey].length) {
            timeSpentPerQuestion[secKey] = savedArr.map(v => Math.max(0, Number(v) || 0));
          }
        });
      }
    }

    // Sync available language options for instructions, live quiz, and result solutions review
    syncQuizAndResultLanguageDropdowns(category);

    const isReattempting = getExamStorageItem('is_reattempting') === 'true' || Boolean(savedSession);

    let hasSavedScore = false;
    const effectiveUser = currentUser || (offlineGuestSession ? readCachedUserProfile() : null);
    if (!isReattempting && (currentUser || offlineGuestSession)) {
      try {
        const subKey = subCategory || 'default';
        const uidLookup = effectiveUser?.uid || 'offline_guest';
        let savedData = null;

        if (currentUser && nativeBridge.isNetworkOnline()) {
          let scoreDocSnap = await getDoc(doc(db, 'scores', `${currentUser.uid}_${category}_${subKey}_${testId || ''}`));
          if (!scoreDocSnap.exists()) {
            scoreDocSnap = await getDoc(doc(db, 'scores', `${currentUser.uid}_${category}_${testId || ''}`));
          }
          if (scoreDocSnap.exists()) {
            savedData = scoreDocSnap.data();
          }
        }

        if (!savedData) {
          savedData = await offlineStore.getLocalResult(`${uidLookup}_${category}_${subKey}_${testId || ''}`)
            || await offlineStore.getLocalResult(`offline_guest_${category}_${subKey}_${testId || ''}`);
        }

        if (savedData) {
          hasSavedScore = true;

          if (savedData.quizState) {
            quizState = savedData.quizState;
          }
          if (savedData.timeSpentPerQuestion) {
            timeSpentPerQuestion = savedData.timeSpentPerQuestion;
          }

          exitCbtWorkstationMode();
          if (subScreen) subScreen.classList.add('hidden');
          if (testSelectionScreen) testSelectionScreen.classList.add('hidden');
          if (instructionsScreen) instructionsScreen.classList.add('hidden');
          quizScreen.classList.add('hidden');

          const totalQ = savedData.totalQuestions || totalFetched;
          const att = savedData.attempted || 0;
          const right = savedData.correct || 0;
          const wrong = savedData.wrong || 0;
          const finalS = savedData.score || 0;
          const fallbackScheme = getMarkingScheme(category, subCategory, '', selectedTestMeta);
          const totalM = savedData.totalMarks || (totalQ * fallbackScheme.positive);

          document.getElementById('res-total').textContent = totalQ;
          document.getElementById('res-attempted').textContent = att;
          document.getElementById('res-unanswered').textContent = totalQ - att;
          document.getElementById('res-correct').textContent = right;
          document.getElementById('res-wrong').textContent = wrong;
          document.getElementById('res-score').textContent = finalS.toFixed(2);
          document.getElementById('res-total-marks').textContent = totalM.toFixed(2);
          updateResultAnalyticsUI(totalQ, att, right, savedData.timeSpentPerQuestion || timeSpentPerQuestion, finalS, totalM);

          if (resultExamBadge) {
            const catName = categoryNames[category] || category.toUpperCase();
            const subName = subCategory.replace('_', ' ').toUpperCase();
            resultExamBadge.textContent = `${catName} - ${subName}`;
          }

          if (resultLogoutBtn) {
            resultLogoutBtn.classList.toggle('hidden', !currentUser);
          }

          const statusContainer = document.getElementById('save-status-container');
          if (statusContainer) {
            statusContainer.innerHTML = loadedFromOffline
              ? '<div class="save-status success">✓ Loaded saved score (Offline Review)</div>'
              : '<div class="save-status success">✓ Loaded saved score from your account</div>';
          }

          renderSolutionsReview();
          resetErrorReportUI();
          resetResultDetailAnalyzeState();

          hideGlobalLoader();
          resultScreen.classList.remove('hidden');
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }
      } catch (e) {
        console.error('Error checking saved score:', e);
      }
    }

    if (!hasSavedScore) {
      if (subScreen) subScreen.classList.add('hidden');
      if (testSelectionScreen) testSelectionScreen.classList.add('hidden');
      hideGlobalLoader();
      if (savedSession || options.skipInstructions) {
        if (instructionsScreen) instructionsScreen.classList.add('hidden');
        const liveToggle = document.getElementById('live-lang-toggle');
        if (liveToggle) liveToggle.value = selectedMockTestLanguage;
        enterCbtWorkstationMode();
        quizScreen.classList.remove('hidden');
        const preservedSecs = (savedSession && Number.isFinite(Number(savedSession.sectionTimeLeft)) && Number(savedSession.sectionTimeLeft) > 0)
          ? Math.round(Number(savedSession.sectionTimeLeft))
          : (savedSession && savedSession.customOverallDurationSeconds === 0 ? 0 : null);
        startSectionQuiz(preservedSecs);
      } else {
        showInstructionsScreen();
      }
    }
  } catch (error) {
    console.error('Error fetching questions:', error);
    showGlobalError('Error loading questions. Please check your connection.');
  }
}

const ACTIVE_EXAM_SESSION_KEY = 'active_exam_session';

function getExamStorageItem(key) {
  try {
    const val = localStorage.getItem(key);
    if (val !== null) return val;
    return sessionStorage.getItem(key);
  } catch (e) {
    return null;
  }
}

function setExamStorageItem(key, value) {
  try {
    localStorage.setItem(key, value);
  } catch (e) {
    try { sessionStorage.setItem(key, value); } catch (err) { }
  }
}

function removeExamStorageItem(key) {
  try { localStorage.removeItem(key); } catch (e) { }
  try { sessionStorage.removeItem(key); } catch (e) { }
}

function saveActiveExamSession() {
  if (!selectedCategory || !selectedSubCategory || !selectedTestId) return;
  try {
    setExamStorageItem(ACTIVE_EXAM_SESSION_KEY, JSON.stringify({
      exam: selectedCategory,
      sub: selectedSubCategory,
      test: selectedTestId,
      testName: selectedTestTitle || selectedTestMeta?.testName || selectedTestId,
      lang: selectedMockTestLanguage,
      timingMode,
      customOverallDurationSeconds,
      activeSectionIndex,
      currentIndex,
      sectionTimeLeft,
      completedSections: Array.from(completedSections || []),
      timeSpentPerQuestion,
      updatedAt: Date.now()
    }));
  } catch (e) { }
}

function getMatchingActiveExamSession(category, subCategory, testId) {
  try {
    const raw = getExamStorageItem(ACTIVE_EXAM_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (
      parsed &&
      parsed.exam === category &&
      parsed.sub === subCategory &&
      parsed.test === testId
    ) {
      return parsed;
    }
  } catch (e) { }
  return null;
}

function clearActiveExamSession() {
  removeExamStorageItem(ACTIVE_EXAM_SESSION_KEY);
  checkResumeBanner();
}

// ── Initialize Global State Tracking ─────────────────
function initializeQuizState() {
  const savedAnswers = getExamStorageItem('current_answers');
  let parsedAnswers = null;
  if (savedAnswers) {
    try {
      parsedAnswers = JSON.parse(savedAnswers);
    } catch (e) {
      console.error('Error parsing saved answers', e);
    }
  }

  quizState = {};
  timeSpentPerQuestion = {};
  SECTION_ORDER.forEach(secKey => {
    if (parsedAnswers && parsedAnswers[secKey] && parsedAnswers[secKey].length === allQuestionsBySection[secKey].length) {
      // Restore answers if they match the question count
      quizState[secKey] = parsedAnswers[secKey];
    } else {
      quizState[secKey] = allQuestionsBySection[secKey].map(() => ({
        status: 'not-visited',
        selectedIdx: -1,
        isCorrect: null,
        isReviewed: false
      }));
    }
    timeSpentPerQuestion[secKey] = allQuestionsBySection[secKey].map(() => 0);
  });
}

// ── CBT Language / Instructions / Workstation Helpers ───────────
function applySectionOrderForLanguage(lang) {
  let base = [...loadedSectionOrder];
  if (selectedCategory !== 'weekly_quiz' && selectedCategory !== 'assam_police') {
    const hasHindi = allQuestionsBySection['hindi'] && allQuestionsBySection['hindi'].length > 0;
    const hasEnglish = allQuestionsBySection['english'] && allQuestionsBySection['english'].length > 0;
    if (lang === 'hi' && hasHindi) {
      base = base.filter(s => s !== 'english');
    } else if (hasEnglish) {
      base = base.filter(s => s !== 'hindi');
    }
  }
  SECTION_ORDER = base.filter(sec => allQuestionsBySection[sec] && allQuestionsBySection[sec].length > 0);
}

function formatDurationLabel(totalSeconds) {
  const secs = Math.max(0, Math.round(Number(totalSeconds) || 0));
  const h = Math.floor(secs / 3600);
  const m = Math.floor((secs % 3600) / 60);
  const s = secs % 60;
  if (h > 0) return `${h}h ${m}m`;
  return `${m}m ${s}s`;
}

let lastScoreSnapshot = null;

function computePerformanceTier(scoreVal, totalMarksVal) {
  const numScore = Number(scoreVal) || 0;
  const numMax = Number(totalMarksVal) || 0;
  const pct = numMax > 0 ? Math.max(0, Math.min(100, (numScore / numMax) * 100)) : 0;
  let tierLabel = 'Foundation';
  let estPercentile = 'Top 70%';
  if (pct >= 85) {
    tierLabel = 'Top 5% (95+ %ile)';
    estPercentile = 'Top 5%';
  } else if (pct >= 72) {
    tierLabel = 'Top 15% (85+ %ile)';
    estPercentile = 'Top 15%';
  } else if (pct >= 60) {
    tierLabel = 'Top 30% (70+ %ile)';
    estPercentile = 'Top 30%';
  } else if (pct >= 45) {
    tierLabel = 'Top 50% (50+ %ile)';
    estPercentile = 'Top 50%';
  }
  return {
    pct,
    scorePctStr: `${pct.toFixed(1)}%`,
    tierLabel,
    estPercentile
  };
}

function updateResultAnalyticsUI(totalQ, attempted, correct, timeMap, scoreVal = null, totalMarksVal = null) {
  let totalSecs = 0;
  if (timeMap && typeof timeMap === 'object') {
    Object.values(timeMap).forEach(arr => {
      if (Array.isArray(arr)) {
        arr.forEach(v => { totalSecs += Number(v) || 0; });
      }
    });
  }
  const accuracy = attempted > 0 ? Math.round((correct / attempted) * 100) : 0;
  const avgSecs = totalQ > 0 ? Math.round(totalSecs / totalQ) : 0;
  const timeText = formatDurationLabel(totalSecs);

  const accEl = document.getElementById('res-accuracy');
  const timeEl = document.getElementById('res-time-taken');
  const avgEl = document.getElementById('res-avg-time');
  if (accEl) accEl.textContent = `${accuracy}%`;
  if (timeEl) timeEl.textContent = timeText;
  if (avgEl) avgEl.textContent = `${avgSecs}s`;

  const resolvedScore = scoreVal != null ? Number(scoreVal) : parseFloat(document.getElementById('res-score')?.textContent || '0');
  const resolvedTotalM = totalMarksVal != null ? Number(totalMarksVal) : parseFloat(document.getElementById('res-total-marks')?.textContent || '0');
  const tierInfo = computePerformanceTier(resolvedScore, resolvedTotalM);

  const pctBadge = document.getElementById('res-score-pct');
  const tierBadge = document.getElementById('res-percentile-tier');
  if (pctBadge) pctBadge.textContent = `Score: ${tierInfo.scorePctStr}`;
  if (tierBadge) tierBadge.textContent = tierInfo.tierLabel;

  lastScoreSnapshot = {
    examTitle: categoryNames[selectedCategory] || selectedCategory.toUpperCase() || 'Mock Test',
    testTitle: selectedTestTitle || (selectedSubCategory ? selectedSubCategory.replace(/_/g, ' ') : 'CBT Mock Test'),
    candidateName: (currentUser && (currentUser.displayName || currentUser.email)) || 'MockOla Candidate',
    totalQ: Number(totalQ) || 0,
    attempted: Number(attempted) || 0,
    skipped: Math.max(0, (Number(totalQ) || 0) - (Number(attempted) || 0)),
    correct: Number(correct) || 0,
    wrong: Math.max(0, (Number(attempted) || 0) - (Number(correct) || 0)),
    scoreStr: Number.isFinite(resolvedScore) ? resolvedScore.toFixed(2) : '0.00',
    totalMarksStr: Number.isFinite(resolvedTotalM) ? resolvedTotalM.toFixed(2) : '0.00',
    scorePctStr: tierInfo.scorePctStr,
    tierLabel: tierInfo.tierLabel,
    accuracy: `${accuracy}%`,
    timeText,
    shareUrl: `https://www.newjobupdates.in/mockola${selectedCategory ? `?exam=${encodeURIComponent(selectedCategory)}` : ''}`
  };
}

function buildScorecardShareText(snap) {
  if (!snap) {
    return 'Practice free timed CBT mock tests on MockOla by NJ Hub: https://www.newjobupdates.in/mockola';
  }
  return [
    `🏆 *MockOla Scorecard — ${snap.examTitle}*`,
    snap.testTitle ? `📝 ${snap.testTitle}` : '',
    `📊 Score: *${snap.scoreStr} / ${snap.totalMarksStr}* (${snap.scorePctStr} · ${snap.tierLabel})`,
    `✅ Right: ${snap.correct} | ❌ Wrong: ${snap.wrong} | 🎯 Accuracy: ${snap.accuracy} | ⏱ ${snap.timeText}`,
    ``,
    `Attempt this free mock test 👉 ${snap.shareUrl}`
  ].filter(Boolean).join('\n');
}

function drawRoundedRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function generateScorecardPngBlob(snap) {
  return new Promise((resolve, reject) => {
    try {
      const W = 1080;
      const H = 1080;
      const canvas = document.createElement('canvas');
      canvas.width = W;
      canvas.height = H;
      const ctx = canvas.getContext('2d');

      const bgGrad = ctx.createLinearGradient(0, 0, W, H);
      bgGrad.addColorStop(0, '#0F172A');
      bgGrad.addColorStop(1, '#111C33');
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, W, H);

      // Decorative emerald glow
      const glow = ctx.createRadialGradient(540, 260, 40, 540, 260, 500);
      glow.addColorStop(0, 'rgba(16, 185, 129, 0.22)');
      glow.addColorStop(1, 'rgba(16, 185, 129, 0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, W, H);

      // Top Header & Watermark Pill
      ctx.fillStyle = '#F8FAFC';
      ctx.font = '800 42px Inter, Arial, sans-serif';
      ctx.fillText('MockOla by NJ Hub', 64, 96);

      ctx.fillStyle = '#94A3B8';
      ctx.font = '600 24px Inter, Arial, sans-serif';
      ctx.fillText('Verified CBT Result Card', 64, 134);

      drawRoundedRect(ctx, 646, 56, 370, 56, 28);
      ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = 'rgba(245, 158, 11, 0.55)';
      ctx.stroke();

      ctx.fillStyle = '#10B981';
      ctx.font = '800 24px Inter, Arial, sans-serif';
      ctx.fillText('MockOla', 674, 93);
      ctx.fillStyle = '#64748B';
      ctx.fillText('|', 790, 93);
      ctx.fillStyle = '#F59E0B';
      ctx.fillText('newjobupdates.in', 810, 93);

      // Main Summary Card Container
      drawRoundedRect(ctx, 56, 178, 968, 720, 28);
      ctx.fillStyle = 'rgba(30, 41, 59, 0.88)';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = 'rgba(16, 185, 129, 0.35)';
      ctx.stroke();

      ctx.textAlign = 'center';
      ctx.fillStyle = '#34D399';
      ctx.font = '700 28px Inter, Arial, sans-serif';
      ctx.fillText(snap.examTitle.toUpperCase(), W / 2, 244);

      ctx.fillStyle = '#F8FAFC';
      ctx.font = '800 34px Inter, Arial, sans-serif';
      const titleTrunc = snap.testTitle.length > 42 ? snap.testTitle.slice(0, 40) + '…' : snap.testTitle;
      ctx.fillText(titleTrunc, W / 2, 294);

      ctx.fillStyle = '#94A3B8';
      ctx.font = '600 24px Inter, Arial, sans-serif';
      ctx.fillText(`Candidate: ${snap.candidateName}`, W / 2, 338);

      // Net Score Highlight Box
      drawRoundedRect(ctx, 140, 376, 800, 210, 22);
      ctx.fillStyle = 'rgba(16, 185, 129, 0.14)';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = 'rgba(16, 185, 129, 0.35)';
      ctx.stroke();

      ctx.fillStyle = '#94A3B8';
      ctx.font = '700 22px Inter, Arial, sans-serif';
      ctx.fillText('FINAL NET SCORE', W / 2, 420);

      ctx.fillStyle = '#34D399';
      ctx.font = '800 84px Inter, Arial, sans-serif';
      ctx.fillText(snap.scoreStr, W / 2, 504);

      ctx.fillStyle = '#CBD5E1';
      ctx.font = '600 26px Inter, Arial, sans-serif';
      ctx.fillText(`out of ${snap.totalMarksStr}  •  ${snap.scorePctStr}  •  ${snap.tierLabel}`, W / 2, 554);

      // 5 Stat Boxes
      const stats = [
        { lbl: 'TOTAL', val: String(snap.totalQ), col: '#F8FAFC' },
        { lbl: 'ATTEMPT', val: String(snap.attempted), col: '#F8FAFC' },
        { lbl: 'SKIP', val: String(snap.skipped), col: '#94A3B8' },
        { lbl: 'RIGHT', val: String(snap.correct), col: '#34D399' },
        { lbl: 'WRONG', val: String(snap.wrong), col: '#F87171' }
      ];
      const boxW = 166;
      const gap = 14;
      const startX = (W - (stats.length * boxW + (stats.length - 1) * gap)) / 2;
      stats.forEach((st, i) => {
        const bx = startX + i * (boxW + gap);
        drawRoundedRect(ctx, bx, 622, boxW, 134, 16);
        ctx.fillStyle = 'rgba(255, 255, 255, 0.04)';
        ctx.fill();
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.24)';
        ctx.stroke();

        ctx.fillStyle = st.col;
        ctx.font = '800 44px Inter, Arial, sans-serif';
        ctx.fillText(st.val, bx + boxW / 2, 688);

        ctx.fillStyle = '#94A3B8';
        ctx.font = '700 20px Inter, Arial, sans-serif';
        ctx.fillText(st.lbl, bx + boxW / 2, 728);
      });

      // Accuracy & Time Strip
      ctx.fillStyle = '#E2E8F0';
      ctx.font = '700 28px Inter, Arial, sans-serif';
      ctx.fillText(`Accuracy: ${snap.accuracy}    •    Time Taken: ${snap.timeText}`, W / 2, 836);

      // Viral Footer CTA
      drawRoundedRect(ctx, 56, 932, 968, 92, 20);
      ctx.fillStyle = '#10B981';
      ctx.fill();

      ctx.fillStyle = '#0F172A';
      ctx.font = '800 30px Inter, Arial, sans-serif';
      ctx.fillText('Practice Free Govt Exam CBT Tests → newjobupdates.in/mockola', W / 2, 988);

      canvas.toBlob(blob => {
        if (blob) resolve(blob);
        else reject(new Error('Canvas toBlob failed'));
      }, 'image/png');
    } catch (err) {
      reject(err);
    }
  });
}

async function shareScorecardOnWhatsApp() {
  const snap = lastScoreSnapshot;
  const text = buildScorecardShareText(snap);

  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function' && snap) {
    try {
      const blob = await generateScorecardPngBlob(snap);
      const fileName = `mockola-${(selectedCategory || 'scorecard').replace(/[^a-z0-9_-]/gi, '-')}.png`;
      const file = new File([blob], fileName, { type: 'image/png' });
      if (!navigator.canShare || navigator.canShare({ files: [file] })) {
        await navigator.share({
          title: `MockOla Scorecard — ${snap.examTitle}`,
          text,
          files: [file]
        });
        return;
      }
    } catch (err) {
      if (err && err.name === 'AbortError') return;
    }
  }

  const waUrl = `https://wa.me/?text=${encodeURIComponent(text)}`;
  nativeBridge.openExternalUrl(waUrl);
}

async function downloadScorecardImage() {
  const snap = lastScoreSnapshot;
  if (!snap) {
    showToast('Complete a test first to save your scorecard.', 'warning');
    return;
  }
  const btn = document.getElementById('download-scorecard-btn');
  if (btn) btn.disabled = true;
  try {
    const blob = await generateScorecardPngBlob(snap);
    const fileName = `MockOla-${(selectedCategory || 'exam').replace(/[^a-z0-9_-]/gi, '-')}-scorecard.png`;
    if (nativeBridge.isCapacitorApp() && navigator.share) {
      const file = new File([blob], fileName, { type: 'image/png' });
      if (!navigator.canShare || navigator.canShare({ files: [file] })) {
        await navigator.share({ title: fileName, files: [file] });
        return;
      }
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    showToast('Scorecard PNG saved!', 'success');
  } catch (err) {
    console.error('Scorecard download error:', err);
    showToast('Could not generate image. Opening text share instead.', 'warning');
    shareScorecardOnWhatsApp();
  } finally {
    if (btn) btn.disabled = false;
  }
}

function cbtEscapeHtml(str) {
  return String(str || '').replace(/[&<>"']/g, ch => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  }[ch]));
}

function extractLeftTightFracOperand(str, slashIdx, simpleLeftRe) {
  if (slashIdx <= 0 || /\s/.test(str[slashIdx - 1])) return null;
  let end = slashIdx;
  let suffix = '';
  const supTailMatch = str.slice(0, end).match(/(?:\u0000MSUP\d+\u0000|[²³°])$/);
  if (supTailMatch) {
    const beforeSup = end - supTailMatch[0].length;
    if (beforeSup > 0 && (str[beforeSup - 1] === ')' || str[beforeSup - 1] === ']')) {
      suffix = supTailMatch[0];
      end = beforeSup;
    }
  }
  const closeCh = str[end - 1];
  if (closeCh === ')' || closeCh === ']') {
    let parenDepth = 0;
    let bracketDepth = 0;
    for (let i = end - 1; i >= 0; i--) {
      const ch = str[i];
      if (ch === '\n' || ch === '<' || ch === '>') return null;
      if (ch === ')') parenDepth++;
      else if (ch === '(') {
        parenDepth--;
        if (parenDepth < 0) return null;
      } else if (ch === ']') bracketDepth++;
      else if (ch === '[') {
        bracketDepth--;
        if (bracketDepth < 0) return null;
      }
      if (parenDepth === 0 && bracketDepth === 0) {
        const beforeOpen = str.slice(0, i);
        const fnMatch = closeCh === ')'
          ? beforeOpen.match(/((?:\d+(?:\.\d+)?)?(?:sin|cos|tan|cot|sec|cosec|csc|log|ln)(?:\u0000MSUP\d+\u0000|[²³])?\s*|[√∛])$/i)
          : null;
        if (fnMatch) {
          const fnStart = i - fnMatch[1].length;
          return {
            start: fnStart,
            raw: str.slice(fnStart, slashIdx),
            display: str.slice(fnStart, slashIdx)
          };
        }
        return {
          start: i,
          raw: str.slice(i, slashIdx),
          display: suffix ? str.slice(i, slashIdx) : str.slice(i + 1, end - 1).trim()
        };
      }
    }
    return null;
  }
  const prefixSlice = str.slice(0, slashIdx);
  const m = prefixSlice.match(simpleLeftRe);
  if (!m) return null;
  return {
    start: slashIdx - m[2].length,
    raw: m[2],
    display: m[2]
  };
}

function extractRightTightFracOperand(str, slashIdx, simpleRightRe) {
  const afterSlash = slashIdx + 1;
  if (afterSlash >= str.length || /\s/.test(str[afterSlash])) return null;
  const rest = str.slice(afterSlash);
  const fnOpenMatch = rest.match(/^((?:\d+(?:\.\d+)?)?(?:sin|cos|tan|cot|sec|cosec|csc|log|ln)(?:\u0000MSUP\d+\u0000|[²³])?\s*|[√∛])?([(\[])/i);
  if (fnOpenMatch && (fnOpenMatch[1] || fnOpenMatch[2] === '(' || fnOpenMatch[2] === '[')) {
    const fnPrefix = fnOpenMatch[1] || '';
    const openIdx = afterSlash + fnPrefix.length;
    let parenDepth = 0;
    let bracketDepth = 0;
    for (let i = openIdx; i < str.length; i++) {
      const ch = str[i];
      if (ch === '\n' || ch === '<' || ch === '>') return null;
      if (ch === '(') parenDepth++;
      else if (ch === ')') {
        parenDepth--;
        if (parenDepth < 0) return null;
      } else if (ch === '[') bracketDepth++;
      else if (ch === ']') {
        bracketDepth--;
        if (bracketDepth < 0) return null;
      }
      if (parenDepth === 0 && bracketDepth === 0) {
        let end = i + 1;
        let suffix = '';
        const supTailMatch = str.slice(end).match(/^(?:\u0000MSUP\d+\u0000|[²³°])/);
        if (supTailMatch) {
          suffix = supTailMatch[0];
          end += suffix.length;
        }
        if (end < str.length && /[\/\w.]/.test(str[end])) return null;
        return {
          end,
          raw: str.slice(afterSlash, end),
          display: (fnPrefix || suffix) ? str.slice(afterSlash, end) : str.slice(openIdx + 1, i).trim()
        };
      }
    }
    return null;
  }
  const m = rest.match(simpleRightRe);
  if (!m) return null;
  const end = afterSlash + m[1].length;
  return { end, raw: m[1], display: m[1] };
}

function formatTightFractions(str, simpleAtomSrc, nonMathPairRe) {
  const simpleLeftRe = new RegExp(`(^|[^\\/\\w.\\u0000])(${simpleAtomSrc})$`);
  const simpleRightRe = new RegExp(`^(${simpleAtomSrc})(?![\\/\\w.])`);
  let out = '';
  let cursor = 0;
  let i = 0;
  while (i < str.length) {
    if (str[i] === '<') {
      const closeTag = str.indexOf('>', i);
      if (closeTag !== -1) {
        i = closeTag + 1;
        continue;
      }
    }
    if (str[i] === '/' && i > cursor && i + 1 < str.length && !/\s/.test(str[i - 1]) && !/\s/.test(str[i + 1])) {
      const left = extractLeftTightFracOperand(str.slice(cursor), i - cursor, simpleLeftRe);
      const right = extractRightTightFracOperand(str, i, simpleRightRe);
      if (left && right && !nonMathPairRe.test(`${left.raw}/${right.raw}`)) {
        const absLeftStart = cursor + left.start;
        out += str.slice(cursor, absLeftStart);
        out += `<span class="math-frac"><span class="math-frac-num">${left.display}</span><span class="math-frac-den">${right.display}</span></span>`;
        cursor = right.end;
        i = right.end;
        continue;
      }
    }
    i++;
  }
  out += str.slice(cursor);
  return out;
}

/** Formats ASCII math expressions into clean HTML symbols (÷, ×, −, √, superscripts) safely. */
function formatMathText(rawText) {
  let str = String(rawText || '');
  if (!str) return '';

  // Protect LaTeX/MathJax blocks, URLs, and calendar dates before escaping and math formatting
  const protectedTokens = [];
  const holdToken = (val) => {
    const idx = protectedTokens.length;
    protectedTokens.push(val);
    return `\u0000MTK${idx}\u0000`;
  };

  str = str.replace(/\$\$[\s\S]*?\$\$|\\\[[\s\S]*?\\\]|\\\([\s\S]*?\\\)|\$(?!\s)[^$\n]*?\S\$|\$\S\$/g, (m) => holdToken(cbtEscapeHtml(m)));
  str = str.replace(/https?:\/\/[^\s<>()]+/gi, (m) => holdToken(cbtEscapeHtml(m)));
  str = str.replace(/\b(?:\d{1,2}\/\d{1,2}\/\d{2,4}|\d{4}\/\d{1,2}\/\d{1,2})\b/g, (m) => holdToken(cbtEscapeHtml(m)));

  str = cbtEscapeHtml(str);

  // Backslash LaTeX-style symbols written without $...$ wrappers
  str = str
    .replace(/\\times\b/g, '×')
    .replace(/\\div\b/g, '÷')
    .replace(/\\pm\b/g, '±')
    .replace(/\\le(?:q)?\b/g, '≤')
    .replace(/\\ge(?:q)?\b/g, '≥')
    .replace(/\\ne(?:q)?\b/g, '≠')
    .replace(/\\approx\b/g, '≈')
    .replace(/\\pi\b/g, 'π')
    .replace(/\\theta\b/g, 'θ')
    .replace(/\\alpha\b/g, 'α')
    .replace(/\\beta\b/g, 'β')
    .replace(/\\gamma\b/g, 'γ')
    .replace(/\\delta\b/g, 'δ')
    .replace(/\\angle\b/g, '∠')
    .replace(/\\triangle\b/g, '△')
    .replace(/\\perp\b/g, '⊥')
    .replace(/\\parallel\b/g, '∥')
    .replace(/\\degree\b|\\circ\b/g, '°')
    .replace(/\\sqrt\s*\{([^{}]+)\}/g, '√($1)')
    .replace(/\\sqrt\b/g, '√');

  // Roots, relational operators, theta, deg, and pi in math contexts
  str = str
    .replace(/\bcbrt\s*\(\s*([^()]+)\s*\)/gi, (_, inner) => `∛(${inner.trim()})`)
    .replace(/\bsqrt\s*\(\s*(\d+(?:\.\d+)?|[a-zA-Z])\s*\)/gi, '√$1')
    .replace(/\bsqrt\s*\(\s*([^()]+)\s*\)/gi, (_, inner) => `√(${inner.trim()})`)
    .replace(/\bsqrt\s*(\d+(?:\.\d+)?)\b/gi, '√$1')
    .replace(/\bsqrt\s+([a-zA-Z])\b/gi, '√$1')
    .replace(/&lt;=/g, '≤')
    .replace(/&gt;=/g, '≥')
    .replace(/!=|&lt;&gt;/g, '≠')
    .replace(/~=/g, '≈')
    .replace(/\+-|\+\/-/g, '±')
    .replace(/\btheta\b/gi, 'θ')
    .replace(/(\d+(?:\.\d+)?)\s*\bdeg\b/gi, '$1°')
    .replace(/(^|[\s(=+\-×÷√])pi(?=$|[\s)*\/^=+\-×÷,?.])/g, '$1π')
    .replace(/(\d)pi\b/g, '$1π');

  // Degree marker like 60^o or 90^°
  str = str.replace(/(\d+(?:\.\d+)?)\s*\^\s*(?:o\b|°)/g, '$1°');

  // Hold formatted superscripts as tokens so inner fractional exponents like 16^(1/2) stay intact
  // while outer expressions like 36^2/12 still recognize the exponent token as a math operand.
  const supTokens = [];
  const holdSup = (expText) => {
    const idx = supTokens.length;
    supTokens.push(`<sup class="math-sup">${expText}</sup>`);
    return `\u0000MSUP${idx}\u0000`;
  };

  str = str.replace(/([a-zA-Z0-9\)\]\?πθαβγδ])\s*\^\s*\(([^()]{1,24})\)/g, (_, base, exp) => {
    const cleanExp = exp.trim().replace(/\s*\*\s*/g, '×').replace(/-/g, '−');
    return `${base}${holdSup(cleanExp)}`;
  });
  str = str.replace(/([a-zA-Z0-9\)\]\?πθαβγδ])\s*\^\s*(-?\d+(?:\.\d+)?)/g, (_, base, exp) => {
    const cleanExp = exp.replace(/-/g, '−');
    return `${base}${holdSup(cleanExp)}`;
  });
  str = str.replace(/([a-zA-Z0-9\)\]\?πθαβγδ])\s*\^\s*(-?(?:[a-zA-Z]|\?))(?![a-zA-Z0-9])/g, (_, base, exp) => {
    const cleanExp = exp.replace(/-/g, '−');
    return `${base}${holdSup(cleanExp)}`;
  });

  // Multiplication (*) -> ×
  str = str.replace(/(\d|[a-zA-Z]|%|\)|\]|\?|π|θ|α|β|γ|δ|\u0000MSUP\d+\u0000)\s*\*(?!\*)\s*(?=\d|[a-zA-Z]|\(|\[|\?|√|∛|π|θ|α|β|γ|δ)/g, '$1 × ');

  // Spaced Division (a / b) -> ÷ (only when spaces surround '/')
  str = str
    .replace(/(\d+(?:\.\d+)?%?|°|\)|\]|\?|π|\u0000MSUP\d+\u0000)\s+\/\s+(?=\d|\(|\[|\?|√|∛|π|[a-zA-Z]\b|(?:sin|cos|tan|cot|sec|cosec|csc|log|ln)\b)/gi, '$1 ÷ ')
    .replace(/(^|[\s(=+\-×÷])([a-zA-Z])\s+\/\s+(?=\d|\(|\[|\?|√|∛|π|[xyzabcnpqr]\b|(?:sin|cos|tan|cot|sec|cosec|csc|log|ln)\b)/gi, '$1$2 ÷ ');

  // Binary subtraction (-) -> −
  str = str.replace(/(\d+(?:\.\d+)?%?|\)|\]|\?|π|\u0000MSUP\d+\u0000|(?:^|[\s(=+])[a-z])\s+-\s+(?=\d|\(|\[|\?|√|∛|π|[a-z]\b)/g, '$1 − ');

  // Protect FY / academic year ratios like 2024/25 cleanly before tight fraction formatting
  str = str.replace(/\b((?:19|20)\d{2}\/\d{2})\b/g, (m) => holdToken(m));

  // Tight (no-space) Numerator/Denominator -> stacked fraction like MathJax \frac (Q6 & Q17 style), preserving units/abbreviations
  const trigAtom = '(?:\\d+(?:\\.\\d+)?)?(?:sin|cos|tan|cot|sec|cosec|csc|log|ln)(?=\\u0000MSUP\\d+\\u0000|[²³\\s(0-9θ])(?:\\u0000MSUP\\d+\\u0000|[²³])?\\s*(?:\\d+(?:\\.\\d+)?°?|[a-z](?![a-zA-Z])|θ|π)';
  const simpleFracAtom = `(?:${trigAtom}|[√∛](?:\\d+(?:\\.\\d+)?(?:[a-z](?![a-zA-Z]))?|[a-z](?![a-zA-Z])|π)(?:\\u0000MSUP\\d+\\u0000|[²³°])?|\\d+(?:\\.\\d+)?(?:[√∛](?:\\d+(?:\\.\\d+)?|[a-z](?![a-zA-Z]))|[a-z](?![a-zA-Z]))?(?:\\u0000MSUP\\d+\\u0000|[²³°])?|[πθαβγ](?:\\u0000MSUP\\d+\\u0000|[²³°])?|[a-z](?![a-zA-Z])(?:\\u0000MSUP\\d+\\u0000|[²³°])?)`;
  const nonMathPairRe = /^(?:m\/s(?:\u0000MSUP\d+\u0000)?|p\/a|a\/c|c\/o|s\/o|d\/o|w\/o|n\/a)$/i;
  str = formatTightFractions(str, simpleFracAtom, nonMathPairRe);

  // Restore superscripts and protected tokens
  str = str.replace(/\u0000MSUP(\d+)\u0000/g, (_, idx) => supTokens[Number(idx)] || '');
  str = str.replace(/\u0000MTK(\d+)\u0000/g, (_, idx) => protectedTokens[Number(idx)] || '');

  return str;
}

let cbtFontScale = 1;

function adjustQuestionFontSize(scale) {
  const next = Number(scale);
  if (!Number.isFinite(next)) return;
  cbtFontScale = Math.max(0.85, Math.min(1.25, next));
  if (quizScreen) {
    quizScreen.style.setProperty('--cbt-q-font-scale', String(cbtFontScale));
  }
  document.querySelectorAll('.cbt-font-btn').forEach(btn => {
    const s = Number(btn.dataset.scale);
    btn.classList.toggle('active', Math.abs(s - cbtFontScale) < 0.02);
  });
}

function findLastSentenceSplitIndex(text) {
  let inStraightQuote = false;
  let curlyDepth = 0;
  let lastSplit = -1;
  const abbrevRe = /\b(?:Mr|Mrs|Ms|Dr|Prof|St|Sr|Jr|No|Nos|Fig|Eq|Vol|Rs|etc|vs|viz|e\.g|i\.e)$/i;

  for (let i = 0; i < text.length - 1; i++) {
    const ch = text[i];
    if (ch === '"' && text[i - 1] !== '\\') {
      const wasOpen = inStraightQuote;
      inStraightQuote = !inStraightQuote;
      if (wasOpen && !inStraightQuote && curlyDepth === 0 && i > 0 && /[.!?।॥]/.test(text[i - 1]) && /\s/.test(text[i + 1])) {
        lastSplit = i + 1;
      }
      continue;
    }
    if (ch === '“') {
      curlyDepth++;
      continue;
    }
    if (ch === '”') {
      if (curlyDepth > 0) curlyDepth--;
      if (!inStraightQuote && curlyDepth === 0 && i > 0 && /[.!?।॥]/.test(text[i - 1]) && /\s/.test(text[i + 1])) {
        lastSplit = i + 1;
      }
      continue;
    }
    if (!inStraightQuote && curlyDepth === 0 && /[.!?।॥]/.test(ch) && /\s/.test(text[i + 1])) {
      if (ch === '.') {
        const beforeSlice = text.slice(Math.max(0, i - 10), i);
        if (abbrevRe.test(beforeSlice)) continue;
      }
      lastSplit = i + 1;
    }
  }
  return lastSplit;
}

function splitBankingPassageAndQuestion(rawText) {
  const text = String(rawText || '').trim();
  if (!text) return { passage: '', question: '' };

  const paragraphs = text.split(/\n\s*\n+/).map(p => p.trim()).filter(Boolean);
  const startsPassageHeader = /^(?:directions?(?:\s*\([^)]*\))?\s*[:\-]|passage(?:\s+for|\s*\([^)]*\))?\s*[:\-]?|comprehension(?:\s+passage)?\s*[:\-]?|cloze\s*test|read\s+the\s+(?:following\s+)?(?:passage|paragraph|extract|text|comprehension)|study\s+the\s+(?:following\s+)?(?:information|data|table|chart|graph|diagram|passage|arrangement|puzzle)|गद्यांश|अनुच्छेद|क्लोज\s*टेस्ट|निम्न\s*(?:गद्यांश|अनुच्छेद|निर्देश)|निर्देश(?:\s*\([^)]*\))?\s*[:\-])/i.test(text);
  const startsLikeDirections = startsPassageHeader || /^(?:directions?|study the following|read the following|in each of the following|answer the questions|निम्नलिखित|निर्देश)/i.test(text);
  const isSyllogism = /(?:^|\s)(?:statements?\b|कथन)/i.test(text) && /(?:conclusions?\b|निष्कर्ष)/i.test(text);

  // 1. Explicit multi-paragraph (\n\n) puzzle / DI / RC / Cloze / Syllogism split (any ending punctuation)
  if (paragraphs.length >= 2) {
    const lastPara = paragraphs[paragraphs.length - 1];
    const firstBlock = paragraphs.slice(0, -1).join('\n\n');
    if (isSyllogism || startsLikeDirections || (firstBlock.length >= 160 && /[.?!:।_"'”]\s*$/.test(lastPara))) {
      return { passage: firstBlock, question: lastPara };
    }
  }

  // 2. Single-newline block ending with a separate question line (with or without '?')
  if (startsLikeDirections && text.length >= 180) {
    const lines = text.split('\n').map(l => l.trim()).filter(Boolean);
    if (lines.length >= 2) {
      const lastLine = lines[lines.length - 1];
      const prefixBlock = lines.slice(0, -1).join('\n');
      if ((startsPassageHeader && prefixBlock.length >= 80) || (lines.length >= 3 && prefixBlock.length >= 160)) {
        return { passage: prefixBlock, question: lastLine };
      }
    }
  }

  // 3. Single-paragraph passage with an explicit "प्रश्न:" / "Question:" / "Ques:" marker before the question
  if (!isSyllogism && text.length >= 140) {
    const qMarkerMatch = text.match(/([\s\S]+?[.!?।॥"'”])\s+((?:प्रश्न|Question|Ques)\s*[:\-]\s*[\s\S]+)$/i);
    if (qMarkerMatch && qMarkerMatch[1].trim().length >= 80 && qMarkerMatch[2].trim().length >= 8) {
      return { passage: qMarkerMatch[1].trim(), question: qMarkerMatch[2].trim() };
    }
  }

  // 4. Single-paragraph passage/cloze-test packed onto one line: split last sentence onto the right side
  if (startsPassageHeader && !isSyllogism && text.length >= 160) {
    const splitIdx = findLastSentenceSplitIndex(text);
    if (splitIdx > 0) {
      const pPart = text.slice(0, splitIdx).trim();
      const qPart = text.slice(splitIdx).trim();
      if (pPart.length >= 80 && qPart.length >= 10) {
        return { passage: pPart, question: qPart };
      }
    }
  }

  return { passage: '', question: text };
}

function syncClearButtonState() {
  const clearBtn = document.getElementById('clear-btn');
  if (!clearBtn) return;
  clearBtn.style.display = 'inline-flex';
  clearBtn.disabled = !answered;
}

function handleSidebarSubmitSection() {
  const currentSectionKey = SECTION_ORDER[activeSectionIndex];
  if (currentSectionKey) recordTimeSpent(currentSectionKey, currentIndex);

  if (timingMode === 'session') {
    if (hasNextSessionGroup()) {
      openSectionTransitionModal();
    } else {
      openSubmitSummaryModal();
    }
    return;
  }

  if (activeSectionIndex < SECTION_ORDER.length - 1) {
    if (timingMode === 'overall') {
      moveToNextSection();
    } else {
      openSectionTransitionModal();
    }
  } else {
    openSubmitSummaryModal();
  }
}

function enterCbtWorkstationMode() {
  if (!ensureCbtDomMounted()) return;
  document.body.classList.add('cbt-exam-active');
  const structCfg = getExamStructureConfig(selectedCategory, selectedSubCategory, selectedTestMeta);
  if (quizScreen) {
    quizScreen.classList.add('cbt-modern-ui');
    CBT_THEME_CLASSES.forEach(cls => quizScreen.classList.remove(cls));
    quizScreen.classList.add(structCfg.themeClass);
  }

  const chooseLabel = document.getElementById('cbt-choose-label');
  if (chooseLabel) chooseLabel.classList.remove('hidden');

  const submitDock = document.getElementById('cbt-submit-dock');
  if (submitDock) submitDock.classList.remove('hidden');

  adjustQuestionFontSize(cbtFontScale || 1);

  const catLabel = categoryNames[selectedCategory] || selectedCategory.toUpperCase();
  const subLabel = (selectedSubCategory || '').replace(/_/g, ' ').toUpperCase();
  const titleEl = document.getElementById('cbt-exam-title');
  const subEl = document.getElementById('cbt-exam-subtitle');
  if (titleEl) titleEl.textContent = selectedTestTitle || catLabel || 'Mock Test';
  if (subEl) subEl.textContent = subLabel ? `${catLabel} • ${subLabel}` : catLabel;

  const nameEl = document.getElementById('cbt-candidate-name');
  const avatarEl = document.getElementById('cbt-candidate-avatar');
  if (nameEl) {
    nameEl.textContent = (currentUser && (currentUser.displayName || currentUser.email)) || 'Guest Candidate';
  }
  if (avatarEl) {
    if (currentUser && currentUser.photoURL) {
      avatarEl.src = currentUser.photoURL;
      avatarEl.style.display = 'block';
    } else {
      avatarEl.removeAttribute('src');
      avatarEl.style.display = 'none';
    }
  }
}

function exitCbtWorkstationMode() {
  document.body.classList.remove('cbt-exam-active', 'cbt-inst-active');
  if (quizScreen) {
    quizScreen.classList.remove('cbt-modern-ui', ...CBT_THEME_CLASSES);
  }
  const submitDock = document.getElementById('cbt-submit-dock');
  if (submitDock) submitDock.classList.add('hidden');
  if (questionLiveTimerInterval) {
    clearInterval(questionLiveTimerInterval);
    questionLiveTimerInterval = null;
  }
  const sidebar = document.querySelector('.quiz-sidebar');
  if (sidebar) sidebar.classList.remove('show-mobile');
  ['submit-summary-modal', 'section-transition-modal', 'question-paper-modal'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.classList.add('hidden');
  });
  if (document.fullscreenElement && document.exitFullscreen) {
    document.exitFullscreen().catch(() => { });
  }
}

function startQuestionLiveTimer(secKey, qIdx) {
  if (questionLiveTimerInterval) {
    clearInterval(questionLiveTimerInterval);
    questionLiveTimerInterval = null;
  }
  const badge = document.getElementById('q-live-timer');
  if (!badge) return;

  const renderLive = () => {
    const prior = (timeSpentPerQuestion[secKey] && timeSpentPerQuestion[secKey][qIdx]) || 0;
    const delta = questionStartTime > 0 ? Math.max(0, Math.floor((Date.now() - questionStartTime) / 1000)) : 0;
    const total = prior + delta;
    const m = String(Math.floor(total / 60)).padStart(2, '0');
    const s = String(total % 60).padStart(2, '0');
    badge.textContent = `⏱ ${m}:${s}`;
  };

  renderLive();
  questionLiveTimerInterval = setInterval(renderLive, 1000);
}

function renderInstructionsBreakdown() {
  const catLabel = categoryNames[selectedCategory] || selectedCategory.toUpperCase();
  const subLabel = (selectedSubCategory || '').replace(/_/g, ' ').toUpperCase();
  const markingSummary = getExamMarkingSummary(selectedCategory, selectedSubCategory, SECTION_ORDER, selectedTestMeta);

  const badgeEl = document.getElementById('inst-exam-badge');
  const titleEl = document.getElementById('inst-exam-title');
  const subTitleEl = document.getElementById('inst-test-subtitle');
  if (badgeEl) badgeEl.textContent = catLabel;
  if (titleEl) titleEl.textContent = selectedTestTitle ? `${selectedTestTitle} — Instructions` : `${catLabel} Instructions`;
  if (subTitleEl) subTitleEl.textContent = `${catLabel}${subLabel ? ' • ' + subLabel : ''} — Review the paper structure before starting your timer.`;

  let totalQuestions = 0;
  let totalMinutes = 0;
  let totalMarksAccum = 0;
  const tbody = document.getElementById('inst-sections-tbody');
  if (tbody) tbody.innerHTML = '';

  const structCfg = getExamStructureConfig(selectedCategory, selectedSubCategory, selectedTestMeta);
  const isSubjectWise = selectedSubCategory === 'subject_wise';
  const effectiveOverallSecs = (isSubjectWise && customOverallDurationSeconds !== null)
    ? customOverallDurationSeconds
    : structCfg.overallDurationSeconds;
  const activeSessions = timingMode === 'session' ? getActiveExamSessions() : [];

  SECTION_ORDER.forEach(secKey => {
    const secList = allQuestionsBySection[secKey] || [];
    const count = secList.length;
    const secMarks = parseFloat(secList.reduce((sum, q) => {
      return sum + getMarkingScheme(selectedCategory, selectedSubCategory, secKey, selectedTestMeta, q).positive;
    }, 0).toFixed(2));
    const secMins = Math.round(getSectionDurationSeconds(selectedCategory, secKey, selectedSubCategory, selectedTestMeta) / 60);
    totalQuestions += count;
    totalMinutes += secMins;
    totalMarksAccum += secMarks;

    if (tbody) {
      const secScheme = getMarkingScheme(selectedCategory, selectedSubCategory, secKey, selectedTestMeta);
      const secNegNote = markingSummary.isVariable
        ? ` <small style="opacity:0.75;">(+${formatMarkNum(secScheme.positive)} / ${secScheme.negative > 0 ? '−' + formatMarkNum(secScheme.negative) : '0'})</small>`
        : '';
      let durLabel = `${secMins} mins`;
      if (timingMode === 'overall') {
        if (effectiveOverallSecs === 0) durLabel = 'No Timer';
        else if (isSubjectWise && SECTION_ORDER.length === 1) durLabel = `${Math.round(effectiveOverallSecs / 60)} mins`;
        else durLabel = 'Flexible (Overall)';
      } else if (timingMode === 'session') {
        const sIdx = getSessionIndexForSection(secKey);
        const sessObj = activeSessions[sIdx];
        durLabel = sessObj ? `${sessObj.name} (${Math.round(sessObj.seconds / 60)}m)` : 'Session Timed';
      }
      const tr = document.createElement('tr');
      tr.innerHTML = `
            <td>${cbtEscapeHtml(SECTION_NAMES[secKey] || secKey)}${secNegNote}</td>
            <td>${count}</td>
            <td>${secMarks}</td>
            <td>${durLabel}</td>
          `;
      tbody.appendChild(tr);
    }
  });

  if (timingMode === 'overall') {
    totalMinutes = Math.round(effectiveOverallSecs / 60);
  } else if (timingMode === 'session' && activeSessions.length > 0) {
    totalMinutes = activeSessions.reduce((sum, s) => sum + Math.round(s.seconds / 60), 0);
  }

  const timeText = (timingMode === 'overall' && effectiveOverallSecs === 0) ? 'No Timer' : `${totalMinutes} mins`;
  const totalMarks = parseFloat(totalMarksAccum.toFixed(2));
  const setTxt = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val; };
  setTxt('inst-total-q', totalQuestions);
  setTxt('inst-total-marks', totalMarks);
  setTxt('inst-total-time', timeText);
  setTxt('inst-marking-scheme', markingSummary.combinedText);
  setTxt('inst-side-q', totalQuestions);
  setTxt('inst-side-marks', totalMarks);
  setTxt('inst-side-time', timeText);

  const candName = (currentUser && (currentUser.displayName || currentUser.email)) || 'Guest Candidate';
  setTxt('inst-candidate-name', candName);
  const candAvatar = document.getElementById('inst-candidate-avatar');
  const candFallback = document.getElementById('inst-candidate-avatar-fallback');
  if (candAvatar && candFallback) {
    if (currentUser && currentUser.photoURL) {
      candAvatar.src = currentUser.photoURL;
      candAvatar.style.display = 'block';
      candFallback.style.display = 'none';
    } else {
      candAvatar.removeAttribute('src');
      candAvatar.style.display = 'none';
      candFallback.style.display = 'flex';
    }
  }

  const secRuleEl = document.getElementById('inst-section-rule');
  if (secRuleEl) {
    if (timingMode === 'overall') {
      secRuleEl.textContent = 'You can switch freely between any subject tabs during the overall exam timer.';
    } else if (timingMode === 'session') {
      secRuleEl.textContent = 'This exam has 2 timed sessions: you can switch freely within Session I, and once Session I is submitted/expired you proceed to Session II and cannot return.';
    } else {
      secRuleEl.textContent = 'Sections are timed individually; once a timed section ends or is submitted, you cannot return to it.';
    }
  }

  const timerRow = document.getElementById('inst-timer-mode-row');
  const timerSelect = document.getElementById('inst-timer-mode-select');
  if (timerRow && timerSelect) {
    const timerLabelEl = timerRow.querySelector('.inst-control-label');
    if (isSubjectWise) {
      const defaultMins = Math.max(1, Math.round(structCfg.overallDurationSeconds / 60));
      const presets = Array.from(new Set([defaultMins, 10, 15, 20, 25, 30, 45])).sort((a, b) => a - b);
      if (timerLabelEl) timerLabelEl.textContent = 'Test Timer:';
      timerSelect.innerHTML = presets.map(m =>
        `<option value="${m}">${m === defaultMins ? `${m} min (Default)` : `${m} min`}</option>`
      ).join('') + '<option value="0">No Timer (Practice)</option>';
      const selectedMins = customOverallDurationSeconds !== null
        ? Math.round(customOverallDurationSeconds / 60)
        : defaultMins;
      timerSelect.value = String(selectedMins);
      timerRow.classList.remove('hidden');
      timerSelect.onchange = (e) => {
        const pickedMins = Number(e.target.value);
        customOverallDurationSeconds = Number.isFinite(pickedMins) && pickedMins >= 0
          ? Math.round(pickedMins * 60)
          : null;
        renderInstructionsBreakdown();
      };
    } else {
      if (timerLabelEl) timerLabelEl.textContent = 'Exam Timer Mode:';
      const allowModeSwitch = SECTION_ORDER.length > 1 && structCfg.allowModeSwitch && timingMode !== 'session';
      timerRow.classList.toggle('hidden', !allowModeSwitch);
      if (allowModeSwitch) {
        const overallTotalMins = Math.round(structCfg.overallDurationSeconds / 60);
        const secTotalMins = Math.round((structCfg.sectionDurationSeconds || TIME_PER_SECTION) / 60);
        timerSelect.innerHTML = `
          <option value="sectional">Sectional Timer (${secTotalMins} min / section)</option>
          <option value="overall">Overall Timer (${overallTotalMins} min total)</option>
        `;
        timerSelect.value = timingMode;
        timerSelect.onchange = (e) => {
          timingMode = e.target.value === 'overall' ? 'overall' : 'sectional';
          renderInstructionsBreakdown();
        };
      }
    }
  }
}

function setInstructionStep(step) {
  const targetStep = (Number(step) === 2) ? 2 : 1;
  const step1 = document.getElementById('inst-step-1');
  const step2 = document.getElementById('inst-step-2');
  const foot1 = document.getElementById('inst-footer-step-1');
  const foot2 = document.getElementById('inst-footer-step-2');
  const tab1 = document.getElementById('inst-tab-1');
  const tab2 = document.getElementById('inst-tab-2');

  if (step1) step1.classList.toggle('hidden', targetStep !== 1);
  if (step2) step2.classList.toggle('hidden', targetStep !== 2);
  if (foot1) foot1.classList.toggle('hidden', targetStep !== 1);
  if (foot2) foot2.classList.toggle('hidden', targetStep !== 2);
  if (tab1) tab1.classList.toggle('active', targetStep === 1);
  if (tab2) tab2.classList.toggle('active', targetStep === 2);

  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function nextInstructionStep() {
  setInstructionStep(2);
}

function prevInstructionStep() {
  setInstructionStep(1);
}

function showInstructionsScreen() {
  if (!ensureCbtDomMounted()) {
    ensureAuthenticatedForTest(null, 'Sign in with Google or your NJ Hub account to start this mock test.');
    return;
  }
  if (!instructionsScreen) {
    enterCbtWorkstationMode();
    quizScreen.classList.remove('hidden');
    currentIndex = 0;
    startSectionQuiz();
    return;
  }

  exitCbtWorkstationMode();
  document.body.classList.add('cbt-inst-active');
  if (quizScreen) quizScreen.classList.add('hidden');
  if (resultScreen) resultScreen.classList.add('hidden');

  renderInstructionsBreakdown();
  setInstructionStep(1);

  const langSelect = document.getElementById('inst-lang-select');
  if (langSelect) {
    langSelect.value = selectedMockTestLanguage;
    langSelect.onchange = (e) => {
      selectedMockTestLanguage = e.target.value;
      applySectionOrderForLanguage(selectedMockTestLanguage);
      activeSectionIndex = 0;
      initializeQuizState();
      renderInstructionsBreakdown();
    };
  }

  const agreeBox = document.getElementById('inst-agree-checkbox');
  const beginBtn = document.getElementById('inst-begin-btn');
  if (agreeBox && beginBtn) {
    agreeBox.checked = false;
    beginBtn.disabled = true;
    agreeBox.onchange = () => {
      beginBtn.disabled = !agreeBox.checked;
    };
  }

  instructionsScreen.classList.remove('hidden');
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function cancelInstructionsScreen() {
  clearActiveExamSession();
  customOverallDurationSeconds = null;
  document.body.classList.remove('cbt-inst-active');
  if (instructionsScreen) instructionsScreen.classList.add('hidden');
  pushUrlState(selectedCategory, selectedSubCategory, null);
  initFromURL(true);
}

function beginExamSession() {
  if (!ensureCbtDomMounted()) {
    ensureAuthenticatedForTest(null, 'Sign in with Google or your NJ Hub account to start this mock test.');
    return;
  }
  const agreeBox = document.getElementById('inst-agree-checkbox');
  if (agreeBox && !agreeBox.checked) {
    showToast('Please accept the declaration before beginning the test.', 'warning');
    return;
  }

  document.body.classList.remove('cbt-inst-active');
  if (instructionsScreen) instructionsScreen.classList.add('hidden');
  activeSectionIndex = 0;
  currentIndex = 0;
  completedSections = new Set();

  const liveToggle = document.getElementById('live-lang-toggle');
  if (liveToggle) liveToggle.value = selectedMockTestLanguage;

  enterCbtWorkstationMode();
  if (quizScreen) quizScreen.classList.remove('hidden');
  startSectionQuiz();
  saveActiveExamSession();
}

function handleSectionBoundaryAdvance() {
  if (timingMode === 'session') {
    const sessions = getActiveExamSessions();
    const curSecKey = SECTION_ORDER[activeSectionIndex];
    const curSessIdx = getSessionIndexForSection(curSecKey);
    const curSess = sessions[curSessIdx];
    const isLastSecInSession = curSess ? (curSecKey === curSess.sections[curSess.sections.length - 1]) : true;

    if (!isLastSecInSession && activeSectionIndex < SECTION_ORDER.length - 1) {
      moveToNextSection();
    } else if (hasNextSessionGroup()) {
      openSectionTransitionModal();
    } else {
      openSubmitSummaryModal();
    }
    return;
  }

  if (activeSectionIndex < SECTION_ORDER.length - 1) {
    if (timingMode === 'overall') {
      moveToNextSection();
    } else {
      openSectionTransitionModal();
    }
  } else {
    openSubmitSummaryModal();
  }
}

function openSectionTransitionModal() {
  const modal = document.getElementById('section-transition-modal');
  if (!modal) {
    if (timingMode === 'session') moveToNextSessionGroup();
    else moveToNextSection();
    return;
  }

  const currentSecKey = SECTION_ORDER[activeSectionIndex];
  const nextSecKey = SECTION_ORDER[activeSectionIndex + 1];
  const descEl = document.getElementById('section-transition-desc');
  const statsEl = document.getElementById('section-transition-stats');

  if (timingMode === 'session') {
    const sessions = getActiveExamSessions();
    const curSessIdx = getSessionIndexForSection(currentSecKey);
    const curSess = sessions[curSessIdx];
    const nextSess = sessions[curSessIdx + 1];
    let total = 0, ans = 0, rev = 0, unans = 0;
    if (curSess) {
      curSess.sections.forEach(sKey => {
        (quizState[sKey] || []).forEach(st => {
          total++;
          if (st.status === 'answered') ans++;
          else if (st.isReviewed) rev++;
          else unans++;
        });
      });
    }
    if (descEl) {
      descEl.textContent = `You are about to submit "${curSess ? curSess.name : 'Session I'}" and move to "${nextSess ? nextSess.name : 'Session II'}". Once submitted, you cannot return to ${curSess ? curSess.name : 'this session'}.`;
    }
    if (statsEl) {
      statsEl.innerHTML = `
            <span>Total: <strong>${total}</strong></span>
            <span>Answered: <strong>${ans}</strong></span>
            <span>Marked: <strong>${rev}</strong></span>
            <span>Not Answered/Visited: <strong>${unans}</strong></span>
          `;
    }
    modal.classList.remove('hidden');
    return;
  }

  const secState = quizState[currentSecKey] || [];
  let ans = 0, rev = 0, unans = 0;
  secState.forEach(st => {
    if (st.status === 'answered') ans++;
    else if (st.isReviewed) rev++;
    else unans++;
  });

  if (descEl) {
    descEl.textContent = `You are about to leave "${SECTION_NAMES[currentSecKey] || currentSecKey}" and start "${SECTION_NAMES[nextSecKey] || nextSecKey}". Once submitted, you cannot return to the current timed section.`;
  }
  if (statsEl) {
    statsEl.innerHTML = `
          <span>Total: <strong>${secState.length}</strong></span>
          <span>Answered: <strong>${ans}</strong></span>
          <span>Marked: <strong>${rev}</strong></span>
          <span>Not Answered/Visited: <strong>${unans}</strong></span>
        `;
  }
  modal.classList.remove('hidden');
}

function closeSectionTransitionModal() {
  const modal = document.getElementById('section-transition-modal');
  if (modal) modal.classList.add('hidden');
}

function confirmMoveToNextSection() {
  closeSectionTransitionModal();
  if (timingMode === 'session') moveToNextSessionGroup();
  else moveToNextSection();
}

function openSubmitSummaryModal() {
  const currentSecKey = SECTION_ORDER[activeSectionIndex];
  if (currentSecKey) {
    recordTimeSpent(currentSecKey, currentIndex);
    questionStartTime = Date.now();
  }

  const modal = document.getElementById('submit-summary-modal');
  const tbody = document.getElementById('submit-summary-tbody');
  if (!modal || !tbody) {
    showResult();
    return;
  }

  tbody.innerHTML = '';
  SECTION_ORDER.forEach(secKey => {
    const list = quizState[secKey] || [];
    let ans = 0, notAns = 0, marked = 0, notVisited = 0;
    list.forEach(st => {
      if (st.isReviewed) {
        if (st.status === 'answered') { ans++; marked++; }
        else marked++;
      } else if (st.status === 'answered') {
        ans++;
      } else if (st.status === 'skipped') {
        notAns++;
      } else {
        notVisited++;
      }
    });
    const tr = document.createElement('tr');
    tr.innerHTML = `
          <td>${cbtEscapeHtml(SECTION_NAMES[secKey] || secKey)}</td>
          <td>${list.length}</td>
          <td>${ans}</td>
          <td>${notAns}</td>
          <td>${marked}</td>
          <td>${notVisited}</td>
        `;
    tbody.appendChild(tr);
  });

  modal.classList.remove('hidden');
}

function closeSubmitSummaryModal() {
  const modal = document.getElementById('submit-summary-modal');
  if (modal) modal.classList.add('hidden');
}

function confirmFinalSubmit() {
  const currentSecKey = SECTION_ORDER[activeSectionIndex];
  if (currentSecKey) recordTimeSpent(currentSecKey, currentIndex);
  closeSubmitSummaryModal();
  showResult();
}

function openQuestionPaperModal() {
  const modal = document.getElementById('question-paper-modal');
  const titleEl = document.getElementById('paper-modal-title');
  const bodyEl = document.getElementById('question-paper-body');
  if (!modal || !bodyEl) return;

  const currentSecKey = SECTION_ORDER[activeSectionIndex];
  if (titleEl) titleEl.textContent = `Question Paper — ${SECTION_NAMES[currentSecKey] || currentSecKey}`;
  bodyEl.innerHTML = '';

  const secState = quizState[currentSecKey] || [];
  questions.forEach((q, idx) => {
    let applyLang = selectedMockTestLanguage;
    if (q.section === 'hindi') applyLang = 'hi';
    if (q.section === 'english') applyLang = 'en';

    const qTxt = typeof q.question === 'object'
      ? (q.question[applyLang] || q.question['en'] || q.question['hi'] || q.question['as'] || q.question['bn'] || q.question['brx'] || '')
      : (q.question || '');

    const st = secState[idx] || {};
    let badge = 'Not Visited';
    if (st.isReviewed && st.status === 'answered') badge = 'Ans & Marked';
    else if (st.isReviewed) badge = 'Marked';
    else if (st.status === 'answered') badge = 'Answered';
    else if (st.status === 'skipped') badge = 'Not Answered';

    const card = document.createElement('div');
    card.className = 'cbt-paper-item';
    card.innerHTML = `
          <div class="cbt-paper-item-head">
            <span>Q${idx + 1}</span>
            <span>${badge}</span>
          </div>
          <div class="cbt-paper-qtext">${formatMathText(qTxt || '[Image Question]')}</div>
        `;
    card.addEventListener('click', () => {
      closeQuestionPaperModal();
      jumpToQuestion(idx);
    });
    bodyEl.appendChild(card);
  });

  modal.classList.remove('hidden');
  ensureMathJax().then(() => {
    if (window.MathJax && window.MathJax.typesetPromise) {
      window.MathJax.typesetPromise([bodyEl]).catch(err => console.warn('MathJax typeset failed:', err));
    }
  });
}

function openInstructionsModal() {
  const modal = document.getElementById('question-paper-modal');
  const titleEl = document.getElementById('paper-modal-title');
  const bodyEl = document.getElementById('question-paper-body');
  if (!modal || !bodyEl) return;

  const markingSummary = getExamMarkingSummary(selectedCategory, selectedSubCategory, SECTION_ORDER, selectedTestMeta);
  if (titleEl) titleEl.textContent = 'Exam Instructions';
  bodyEl.innerHTML = `
        <div class="inst-rules-box" style="margin-bottom:0;">
          <ol class="inst-rules-list">
            <li>Countdown timer in the top bar tracks remaining time. Sections/exam auto-submit at 00:00.</li>
            <li>Marking scheme: ${markingSummary.ruleHtml}</li>
            <li>Questions saved as <strong>Answered &amp; Marked for Review</strong> are included in evaluation.</li>
            <li>Click any question number in the right palette or Question Paper modal to jump directly.</li>
          </ol>
          <div class="inst-legend-grid" style="margin-top:12px;">
            <div class="inst-legend-item"><span class="legend-dot gray"></span><span>Not Visited</span></div>
            <div class="inst-legend-item"><span class="legend-dot red"></span><span>Not Answered</span></div>
            <div class="inst-legend-item"><span class="legend-dot green"></span><span>Answered</span></div>
            <div class="inst-legend-item"><span class="legend-dot yellow"></span><span>Marked for Review</span></div>
            <div class="inst-legend-item"><span class="legend-dot yellow-green"></span><span>Answered &amp; Marked</span></div>
          </div>
        </div>
      `;
  modal.classList.remove('hidden');
}

function closeQuestionPaperModal() {
  const modal = document.getElementById('question-paper-modal');
  if (modal) modal.classList.add('hidden');
}

function toggleExamFullscreen() {
  if (!document.fullscreenElement) {
    if (document.documentElement.requestFullscreen) {
      document.documentElement.requestFullscreen().catch(() => { });
    }
  } else if (document.exitFullscreen) {
    document.exitFullscreen().catch(() => { });
  }
}

// ── Section Tabs Navigation (Always Visible in CBT Mode) ───────────
function renderSectionTabs() {
  const container = document.getElementById('section-tabs-container');
  if (!container) return;

  if (!SECTION_ORDER || SECTION_ORDER.length === 0) {
    container.classList.add('hidden');
    return;
  }

  container.classList.remove('hidden');
  container.innerHTML = '';

  const curSecKey = SECTION_ORDER[activeSectionIndex];
  const activeSessIdx = timingMode === 'session' ? getSessionIndexForSection(curSecKey) : 0;

  SECTION_ORDER.forEach((secKey, index) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'section-tab-btn';
    const label = SECTION_NAMES[secKey] || secKey;

    if (index === activeSectionIndex) {
      btn.classList.add('active');
      btn.textContent = label;
    } else if (timingMode === 'sectional') {
      if (index < activeSectionIndex || completedSections.has(secKey)) {
        btn.classList.add('is-completed');
        btn.textContent = `${label} ✓`;
        btn.disabled = true;
        btn.title = 'Section completed';
      } else {
        btn.classList.add('is-locked');
        btn.textContent = `🔒 ${label}`;
        btn.disabled = true;
        btn.title = 'Locked until current timed section completes';
      }
    } else if (timingMode === 'session') {
      const btnSessIdx = getSessionIndexForSection(secKey);
      if (btnSessIdx < activeSessIdx || completedSections.has(secKey)) {
        btn.classList.add('is-completed');
        btn.textContent = `${label} ✓`;
        btn.disabled = true;
        btn.title = 'Session completed';
      } else if (btnSessIdx > activeSessIdx) {
        btn.classList.add('is-locked');
        btn.textContent = `🔒 ${label}`;
        btn.disabled = true;
        btn.title = 'Locked until current session completes';
      } else {
        btn.textContent = label;
        btn.onclick = () => switchSection(index);
      }
    } else {
      btn.textContent = label;
      btn.onclick = () => switchSection(index);
    }

    container.appendChild(btn);
  });
}

function switchSection(index) {
  if (index === activeSectionIndex) return;

  const currentSectionKey = SECTION_ORDER[activeSectionIndex];
  recordTimeSpent(currentSectionKey, currentIndex);

  activeSectionIndex = index;
  currentIndex = 0; // Default to the first question of the newly selected section

  startSectionQuiz();
}

function getSectionDurationSeconds(category, sectionKey, subCategory = selectedSubCategory, testMeta = selectedTestMeta) {
  if (category === 'banking') {
    const sub = String(subCategory || '').toLowerCase().trim();
    const titleHint = `${sub} ${(testMeta && (testMeta.testName || testMeta.title)) || selectedTestTitle || ''} ${selectedTestId || ''}`.toLowerCase();
    const stage = detectTestStage(testMeta || titleHint, category, sub);
    const isRrb = (sub === 'rrb_clerk' || sub === 'rrb_po' || /\brrb[\s_-]*(?:clerk|po)\b/i.test(titleHint));

    if (stage === 'stage2') {
      if (isRrb) {
        if (sectionKey === 'reasoning') return 30 * 60;
        if (sectionKey === 'quant') return 30 * 60;
        if (sectionKey === 'gk') return 15 * 60;
        if (sectionKey === 'english' || sectionKey === 'hindi') return 30 * 60;
        if (sectionKey === 'computer') return 15 * 60;
      }
      const isPoMains = (sub === 'ibps_po' || sub === 'sbi_po' || /\b(?:ibps|sbi)[\s_-]*po\b/i.test(titleHint));
      if (sectionKey === 'reasoning') return (isPoMains ? 50 : 45) * 60;
      if (sectionKey === 'quant') return 45 * 60;
      if (sectionKey === 'gk') return 35 * 60;
      if (sectionKey === 'english' || sectionKey === 'hindi') return (isPoMains ? 40 : 35) * 60;
      if (sectionKey === 'computer') return 20 * 60;
    } else if (isRrb) {
      if (sectionKey === 'reasoning') return 25 * 60;
      if (sectionKey === 'quant') return 20 * 60;
    } else {
      return 20 * 60;
    }
  }
  if (category === 'weekly_quiz') return 15 * 60;
  if (testMeta && typeof testMeta === 'object') {
    const secMetaDur = testMeta.sectionMinutes ?? testMeta.sectionDurationMinutes;
    if (secMetaDur != null && Number.isFinite(Number(secMetaDur)) && Number(secMetaDur) > 0) {
      return Math.round(Number(secMetaDur) * 60);
    }
  }
  const rule = EXAM_STRUCTURE_RULES[category] || EXAM_STRUCTURE_RULES.others;
  return Number(rule.sectionDurationSeconds) > 0 ? Number(rule.sectionDurationSeconds) : TIME_PER_SECTION;
}

// ── Start A Specific Section ─────────────────────────
function startSectionQuiz(preservedTimeLeft = null) {
  if (!ensureCbtDomMounted()) {
    ensureAuthenticatedForTest(null, 'Sign in with Google or your NJ Hub account to start this mock test.');
    return;
  }
  const currentSectionKey = SECTION_ORDER[activeSectionIndex];
  questions = allQuestionsBySection[currentSectionKey];

  // If a section is empty, automatically jump to next valid section
  if (questions.length === 0 && activeSectionIndex < SECTION_ORDER.length - 1) {
    activeSectionIndex++;
    currentIndex = 0;
    startSectionQuiz(preservedTimeLeft);
    return;
  } else if (questions.length === 0) {
    showResult();
    return;
  }

  const hasPreservedTime = preservedTimeLeft != null && Number.isFinite(Number(preservedTimeLeft)) && Number(preservedTimeLeft) > 0;

  // Handle timer logic based on mode
  const structCfg = getExamStructureConfig(selectedCategory, selectedSubCategory, selectedTestMeta);
  if (timingMode === 'overall') {
    const activeOverallSecs = (selectedSubCategory === 'subject_wise' && customOverallDurationSeconds !== null)
      ? customOverallDurationSeconds
      : structCfg.overallDurationSeconds;
    if (activeOverallSecs === 0) {
      if (timerInterval) {
        clearInterval(timerInterval);
        timerInterval = null;
      }
      sectionTimeLeft = 0;
      if (timerBadge) timerBadge.classList.remove('danger');
      updateTimerDisplay();
    } else if (!timerInterval) {
      sectionTimeLeft = hasPreservedTime ? Number(preservedTimeLeft) : activeOverallSecs;
      timerBadge.classList.remove('danger');
      startSectionTimer();
    }
  } else if (timingMode === 'session') {
    if (!timerInterval) {
      const sessions = getActiveExamSessions();
      const curSess = sessions[getSessionIndexForSection(currentSectionKey)];
      sectionTimeLeft = hasPreservedTime
        ? Number(preservedTimeLeft)
        : (curSess ? curSess.seconds : structCfg.overallDurationSeconds);
      timerBadge.classList.remove('danger');
      startSectionTimer();
    }
  } else {
    if (timerInterval) {
      clearInterval(timerInterval);
      timerInterval = null;
    }
    sectionTimeLeft = hasPreservedTime
      ? Number(preservedTimeLeft)
      : getSectionDurationSeconds(selectedCategory, currentSectionKey, selectedSubCategory, selectedTestMeta);
    timerBadge.classList.remove('danger');
    startSectionTimer();
  }

  // Update Header with Active Section Banner Info
  const titleSpan = document.getElementById('sidebar-subject-title');
  if (titleSpan) {
    titleSpan.textContent = SECTION_NAMES[currentSectionKey] || currentSectionKey;
  }

  const showSectionSubmit =
    (timingMode === 'sectional' && activeSectionIndex < SECTION_ORDER.length - 1) ||
    (timingMode === 'session' && hasNextSessionGroup());
  const subBtnText = timingMode === 'session' ? 'Submit Session' : 'Submit Section';
  ['sidebar-submit-section-btn', 'mobile-submit-section-btn'].forEach(btnId => {
    const btn = document.getElementById(btnId);
    if (btn) {
      btn.classList.toggle('hidden', !showSectionSubmit);
      btn.textContent = subBtnText;
    }
  });

  renderSectionTabs();
  loadQuestion();
  renderPalette();
}

// ── Sectional Countdown Logic ────────────────────────
function startSectionTimer() {
  updateTimerDisplay();
  timerInterval = setInterval(() => {
    sectionTimeLeft--;
    updateTimerDisplay();
    saveActiveExamSession();
    if (sectionTimeLeft <= 60) {
      timerBadge.classList.add('danger');
    }
    if (sectionTimeLeft <= 0) {
      clearInterval(timerInterval);
      timerInterval = null;
      const currentSectionKey = SECTION_ORDER[activeSectionIndex];
      recordTimeSpent(currentSectionKey, currentIndex);

      if (timingMode === 'overall') {
        showToast('Time is up for the entire exam!', 'info');
        showResult();
      } else if (timingMode === 'session') {
        if (hasNextSessionGroup()) {
          showToast('Time is up for Session I! Moving to Session II.', 'info');
          moveToNextSessionGroup();
        } else {
          showToast('Time is up for the exam!', 'info');
          showResult();
        }
      } else {
        showToast(`Time is up for ${SECTION_NAMES[currentSectionKey]}! Moving to next subject.`, 'info');
        moveToNextSection();
      }
    }
  }, 1000);
}

function updateTimerDisplay() {
  if (timingMode === 'overall' && selectedSubCategory === 'subject_wise' && customOverallDurationSeconds === 0) {
    timerDisplay.textContent = '[Practice] No Timer';
    return;
  }
  const mins = Math.floor(sectionTimeLeft / 60).toString().padStart(2, '0');
  const secs = (sectionTimeLeft % 60).toString().padStart(2, '0');
  const currentSectionKey = SECTION_ORDER[activeSectionIndex];
  if (timingMode === 'overall') {
    timerDisplay.textContent = `[Overall] ${mins}:${secs}`;
  } else if (timingMode === 'session') {
    const sessions = getActiveExamSessions();
    const curSess = sessions[getSessionIndexForSection(currentSectionKey)];
    timerDisplay.textContent = `[${curSess ? curSess.name : 'Session'}] ${mins}:${secs}`;
  } else {
    timerDisplay.textContent = `[${SECTION_NAMES[currentSectionKey]}] ${mins}:${secs}`;
  }
}

function moveToNextSection() {
  if (timingMode === 'sectional') {
    const doneSection = SECTION_ORDER[activeSectionIndex];
    if (doneSection) completedSections.add(doneSection);
  }

  if (activeSectionIndex < SECTION_ORDER.length - 1) {
    activeSectionIndex++;
    currentIndex = 0;
    startSectionQuiz();
  } else {
    clearInterval(timerInterval);
    timerInterval = null;
    showResult();
  }
}

// ── Load Question ────────────────────────────────────
function loadQuestion() {
  const currentSectionKey = SECTION_ORDER[activeSectionIndex];
  const state = quizState[currentSectionKey][currentIndex];
  if (state.status === 'not-visited') {
    state.status = 'skipped';
  }

  answered = (state.status === 'answered');
  selectedOption = state.selectedIdx;

  const q = questions[currentIndex];
  const structCfg = getExamStructureConfig(selectedCategory, selectedSubCategory, selectedTestMeta);

  let applyLang = selectedMockTestLanguage === 'en_hi' ? 'en' : selectedMockTestLanguage;
  if (q.section === 'hindi') applyLang = 'hi';
  if (q.section === 'english') applyLang = 'en';

  // Fallback chain: selected lang → English → Hindi → others (prevents blank questions)
  const rawQuestionLangText = typeof q.question === 'object'
    ? (q.question[applyLang] || q.question['en'] || q.question['hi'] || q.question['as'] || q.question['bn'] || q.question['brx'] || '')
    : (q.question || '');

  const explicitPassage = (q.passage && typeof q.passage === 'object')
    ? (q.passage[applyLang] || q.passage['en'] || q.passage['hi'] || '')
    : '';

  let passageStr = explicitPassage ? String(explicitPassage).trim() : '';
  let mainQStr = rawQuestionLangText;

  if (!passageStr) {
    const splitRes = splitBankingPassageAndQuestion(rawQuestionLangText);
    passageStr = splitRes.passage;
    mainQStr = splitRes.question;
  }

  if (structCfg.multiStatementFormat) {
    mainQStr = formatMultiStatementQuestion(mainQStr);
  }

  const splitBody = document.getElementById('cbt-split-body');
  const passagePane = document.getElementById('question-passage-pane');
  const passageTextEl = document.getElementById('question-passage-text');
  const passageImgEl = document.getElementById('question-passage-image');
  const qImgUrl = q.imageUrl ? String(q.imageUrl).trim() : '';
  const hasSplit = Boolean(passageStr || (qImgUrl && mainQStr.length > 0 && /chart|table|graph|diagram|data|study|given|निम्नलिखित|तालिका|ग्राफ/i.test(mainQStr)));

  if (splitBody) splitBody.classList.toggle('has-passage-split', hasSplit);
  if (passagePane) passagePane.classList.toggle('hidden', !hasSplit);
  if (passageTextEl) passageTextEl.innerHTML = formatMathText(passageStr);
  if (passageImgEl) {
    if (hasSplit && qImgUrl) {
      passageImgEl.src = qImgUrl;
      passageImgEl.classList.add('visible');
    } else {
      passageImgEl.classList.remove('visible');
      passageImgEl.src = '';
    }
  }

  const qNumPrefix = `Q.${currentIndex + 1}:`;
  const strippedMainQ = String(mainQStr || '').replace(/^\s*Q\.?\s*\d+\s*[:.)-]?\s*/i, '');
  const finalMainQ = strippedMainQ ? `${qNumPrefix}\u00A0 ${strippedMainQ}` : qNumPrefix;
  questionText.innerHTML = formatMathText(finalMainQ);

  const bilingualEl = document.getElementById('question-bilingual-text');
  const showBilingual = (selectedMockTestLanguage === 'en_hi' && q.section !== 'english' && q.section !== 'hindi' && q.question && q.question['hi'] && q.question['hi'].trim() !== '');
  if (bilingualEl) {
    if (showBilingual) {
      const explicitHiPassage = (q.passage && typeof q.passage === 'object' && q.passage['hi']) ? String(q.passage['hi']).trim() : '';
      const hiSplit = !explicitPassage ? splitBankingPassageAndQuestion(q.question['hi']) : { passage: explicitHiPassage, question: q.question['hi'] };
      const hiPassageStr = explicitHiPassage || hiSplit.passage || '';
      if (passageTextEl && hiPassageStr && hiPassageStr !== passageStr) {
        passageTextEl.innerHTML = formatMathText(passageStr ? `${passageStr}\n\n${hiPassageStr}` : hiPassageStr);
        if (splitBody) splitBody.classList.add('has-passage-split');
        if (passagePane) passagePane.classList.remove('hidden');
      }
      let hiOut = hiSplit.question || q.question['hi'];
      if (structCfg.multiStatementFormat) hiOut = formatMultiStatementQuestion(hiOut);
      bilingualEl.innerHTML = formatMathText(hiOut);
      bilingualEl.classList.remove('hidden');
    } else {
      bilingualEl.innerHTML = '';
      bilingualEl.classList.add('hidden');
    }
  }

  // Show/hide question image (when not moved into left passage pane)
  if (questionImage) {
    if (qImgUrl && !(hasSplit && passageImgEl)) {
      questionImage.src = qImgUrl;
      questionImage.classList.add('visible');
    } else {
      questionImage.classList.remove('visible');
      questionImage.src = '';
    }
  }

  optionsList.innerHTML = '';
  optionsList.classList.toggle('has-five-options', q.options.length === 5);
  const keys = OPTION_LABELS;
  const optionKeys = OPTION_KEYS;

  q.options.forEach((opt, i) => {
    const btn = document.createElement('button');
    btn.className = 'option-btn';

    const optImgUrl = (q.optionImages && q.optionImages[i]) ? String(q.optionImages[i]).trim() : '';
    if (optImgUrl) {
      btn.classList.add('has-image');
      btn.innerHTML = `<span class="key">${keys[i]}</span><img class="option-image" src="${optImgUrl}" loading="lazy" decoding="async" alt="Option ${keys[i]}" />`;
    } else {
      const optPrimary = typeof opt === 'object' ? (opt[applyLang] || opt['en'] || opt['hi'] || opt['as'] || opt['bn'] || opt['brx'] || '') : (opt || '');
      let optHtml = formatMathText(optPrimary);
      if (selectedMockTestLanguage === 'en_hi' && q.section !== 'english' && q.section !== 'hindi' && typeof opt === 'object') {
        const optEn = String(opt['en'] || '').trim();
        const optHi = String(opt['hi'] || '').trim();
        if (optEn && optHi && optHi !== optEn) {
          optHtml = `${formatMathText(optEn)}/${formatMathText(optHi)}`;
        } else {
          optHtml = formatMathText(optEn || optHi || optPrimary);
        }
      }
      btn.innerHTML = `<span class="key">${keys[i]}</span><span class="opt-text">${optHtml}</span>`;
    }

    if (answered && i === selectedOption) {
      btn.classList.add('selected');
    }
    btn.addEventListener('click', () => selectOption(i, btn));
    optionsList.appendChild(btn);
  });

  const prevBtn = document.getElementById('prev-question-btn');
  if (prevBtn) {
    const canCrossBack =
      timingMode === 'overall' ||
      (timingMode === 'session' && activeSectionIndex > SECTION_ORDER.indexOf((getActiveExamSessions()[getSessionIndexForSection(currentSectionKey)] || {}).sections?.[0] || currentSectionKey));
    prevBtn.style.display = 'inline-flex';
    prevBtn.disabled = (currentIndex === 0 && !canCrossBack);
  }

  syncClearButtonState();

  updateNextButtonText();
  saveActiveExamSession();

  questionText.classList.remove('slide-in');
  optionsList.classList.remove('slide-in');
  void questionText.offsetWidth;
  questionText.classList.add('slide-in');
  optionsList.classList.add('slide-in');

  // Record start time for time-per-question tracking & live stopwatch
  questionStartTime = Date.now();
  startQuestionLiveTimer(currentSectionKey, currentIndex);

  ensureMathJax().then(() => {
    if (window.MathJax && window.MathJax.typesetPromise) {
      window.MathJax.typesetPromise().catch(err => console.warn('MathJax typeset failed:', err));
    }
  });
}

// ── Update Submit/Next Button Text ────────────────────
function updateNextButtonText() {
  const isLastQuestion = (currentIndex === questions.length - 1);
  const isLastSection = (activeSectionIndex === SECTION_ORDER.length - 1);
  if (!isLastQuestion) {
    nextBtn.textContent = 'Save & Next';
  } else if (timingMode === 'session') {
    nextBtn.textContent = (!isLastSection && hasNextSessionGroup()) ? 'Save & Next' : (hasNextSessionGroup() ? 'Submit Session' : 'Submit Test');
  } else {
    nextBtn.textContent = isLastSection ? 'Submit Test' : 'Save & Next';
  }
}

// ── Select Option ────────────────────────────────────
function selectOption(index, btn) {
  answered = true;
  selectedOption = index;

  const q = questions[currentIndex];
  const allBtns = optionsList.querySelectorAll('.option-btn');

  allBtns.forEach(b => b.classList.remove('selected'));
  btn.classList.add('selected');

  const optionKeys = OPTION_KEYS;
  const selectedKey = optionKeys[index];
  const correctKey = String(q.answer || '').toLowerCase();
  const isCorrect = (selectedKey === correctKey);

  const currentSectionKey = SECTION_ORDER[activeSectionIndex];
  const prevState = quizState[currentSectionKey][currentIndex];

  quizState[currentSectionKey][currentIndex] = {
    ...prevState,
    status: 'answered',
    selectedIdx: index,
    isCorrect: isCorrect
  };

  // Save progress dynamically
  setExamStorageItem('current_answers', JSON.stringify(quizState));

  syncClearButtonState();

  renderPalette();
  updateNextButtonText();
}

// ── Review Button Click ──────────────────────────────
function handleReviewClick() {
  const currentSectionKey = SECTION_ORDER[activeSectionIndex];
  const state = quizState[currentSectionKey][currentIndex];

  // Accumulate time spent on this question
  recordTimeSpent(currentSectionKey, currentIndex);

  quizState[currentSectionKey][currentIndex].isReviewed = true;

  if (state.status === 'not-visited') {
    quizState[currentSectionKey][currentIndex].status = 'skipped';
  }

  if (currentIndex < questions.length - 1) {
    currentIndex++;
    loadQuestion();
    renderPalette();
  } else {
    renderPalette();
    updateNextButtonText();
    handleSectionBoundaryAdvance();
  }
}

// ── Skip or Next Click Trigger ────────────────────────
function handleNextClick() {
  const currentSectionKey = SECTION_ORDER[activeSectionIndex];
  const state = quizState[currentSectionKey][currentIndex];

  // Accumulate time spent on this question
  recordTimeSpent(currentSectionKey, currentIndex);

  quizState[currentSectionKey][currentIndex].isReviewed = false; // Clear review on normal next

  if (state.status === 'not-visited') {
    quizState[currentSectionKey][currentIndex].status = 'skipped';
  }

  if (currentIndex < questions.length - 1) {
    currentIndex++;
    loadQuestion();
    renderPalette();
  } else {
    renderPalette();
    updateNextButtonText();
    handleSectionBoundaryAdvance();
  }
}

// ── Question Palette Render & Live Counts ──────────────
function renderPalette() {
  if (!paletteGrid) return;
  paletteGrid.innerHTML = '';

  const currentSectionKey = SECTION_ORDER[activeSectionIndex];
  const currentSectionState = quizState[currentSectionKey] || [];

  let cntAnswered = 0;
  let cntSkipped = 0;
  let cntNotVisited = 0;
  let cntReview = 0;
  let cntReviewAnswered = 0;

  currentSectionState.forEach((state, i) => {
    if (state.isReviewed) {
      if (state.status === 'answered') cntReviewAnswered++;
      else cntReview++;
    } else if (state.status === 'answered') {
      cntAnswered++;
    } else if (state.status === 'skipped') {
      cntSkipped++;
    } else {
      cntNotVisited++;
    }

    const btn = document.createElement('button');
    btn.className = 'palette-btn';
    btn.textContent = i + 1;

    if (i === currentIndex) {
      btn.classList.add('active');
    }
    if (state.isReviewed) {
      if (state.status === 'answered') {
        btn.classList.add('review-answered');
      } else {
        btn.classList.add('review');
      }
    } else if (state.status === 'answered') {
      btn.classList.add('answered');
    } else if (state.status === 'skipped') {
      btn.classList.add('skipped');
    } else {
      btn.classList.add('not-visited');
    }

    btn.addEventListener('click', () => jumpToQuestion(i));
    paletteGrid.appendChild(btn);
  });

  const setCount = (id, val) => {
    const el = document.getElementById(id);
    if (el) el.textContent = val;
  };
  setCount('cnt-answered', cntAnswered);
  setCount('cnt-skipped', cntSkipped);
  setCount('cnt-not-visited', cntNotVisited);
  setCount('cnt-review', cntReview);
  setCount('cnt-review-answered', cntReviewAnswered);
}

// ── Jump to Question Palette Navigation ──────────────
function jumpToQuestion(index) {
  // Auto-hide the quiz slider/sidebar on mobile when a question number is clicked
  const sidebar = document.querySelector('.quiz-sidebar');
  if (sidebar) {
    sidebar.classList.remove('show-mobile');
  }

  if (index === currentIndex) return;

  const currentSectionKey = SECTION_ORDER[activeSectionIndex];

  // Accumulate time spent on the question we're leaving
  recordTimeSpent(currentSectionKey, currentIndex);

  const currentState = quizState[currentSectionKey][currentIndex];
  if (currentState.status === 'not-visited') {
    quizState[currentSectionKey][currentIndex].status = 'skipped';
  }

  currentIndex = index;
  loadQuestion();
  renderPalette();
}

// ── Record Time Spent on Current Question ────────────
function recordTimeSpent(sectionKey, qIndex) {
  if (questionStartTime > 0) {
    const elapsed = Math.round((Date.now() - questionStartTime) / 1000);
    if (timeSpentPerQuestion[sectionKey] && timeSpentPerQuestion[sectionKey][qIndex] !== undefined) {
      timeSpentPerQuestion[sectionKey][qIndex] += elapsed;
    }
    questionStartTime = 0;
  }
}

function resetResultDetailAnalyzeState() {
  if (resultScreen) resultScreen.classList.remove('mobile-detail-open');
  const btn = document.getElementById('detail-analyze-btn');
  if (btn) {
    btn.setAttribute('aria-expanded', 'false');
    const labelSpan = btn.querySelector('span');
    if (labelSpan) labelSpan.textContent = 'Detail Analyze';
  }
}

function toggleResultDetailAnalyze() {
  if (!resultScreen) return;
  const isOpen = resultScreen.classList.toggle('mobile-detail-open');
  const btn = document.getElementById('detail-analyze-btn');
  if (btn) {
    btn.setAttribute('aria-expanded', String(isOpen));
    const labelSpan = btn.querySelector('span');
    if (labelSpan) labelSpan.textContent = isOpen ? 'Hide Detail Analyze' : 'Detail Analyze';
  }
}

// ── Show Final Score Breakdown ───────────────────────
function showResult() {
  if (timerInterval) {
    clearInterval(timerInterval);
    timerInterval = null;
  }

  // Clear saved progress on finish
  removeExamStorageItem('current_answers');
  removeExamStorageItem('is_reattempting');
  clearActiveExamSession();

  // Record time for the last question being viewed
  const lastSectionKey = SECTION_ORDER[activeSectionIndex];
  recordTimeSpent(lastSectionKey, currentIndex);

  exitCbtWorkstationMode();
  quizScreen.classList.add('hidden');
  if (instructionsScreen) instructionsScreen.classList.add('hidden');
  resetErrorReportUI();
  resetResultDetailAnalyzeState();
  resultScreen.classList.remove('hidden');
  window.scrollTo({ top: 0, behavior: 'smooth' });

  correctCount = 0;
  wrongCount = 0;
  let attemptedCount = 0;
  score = 0;
  let totalQuestionsAcrossQuiz = 0;
  let totalPossible = 0;
  const sectionBreakdown = {};

  SECTION_ORDER.forEach(secKey => {
    const sectState = quizState[secKey] || [];
    const secQuestions = allQuestionsBySection[secKey] || [];
    totalQuestionsAcrossQuiz += sectState.length;
    let secCorrect = 0, secWrong = 0, secAttempted = 0;
    let secScore = 0, secMaxMarks = 0;

    sectState.forEach((state, idx) => {
      const qObj = secQuestions[idx] || null;
      const scheme = getMarkingScheme(selectedCategory, selectedSubCategory, secKey, selectedTestMeta, qObj);
      secMaxMarks += scheme.positive;
      totalPossible += scheme.positive;

      if (state.status === 'answered') {
        attemptedCount++;
        secAttempted++;
        if (state.isCorrect) {
          correctCount++;
          secCorrect++;
          score += scheme.positive;
          secScore += scheme.positive;
        } else {
          wrongCount++;
          secWrong++;
          score -= scheme.negative;
          secScore -= scheme.negative;
        }
      }
    });

    sectionBreakdown[secKey] = {
      total: sectState.length,
      attempted: secAttempted,
      correct: secCorrect,
      wrong: secWrong,
      totalMarks: parseFloat(secMaxMarks.toFixed(2)),
      score: parseFloat(secScore.toFixed(2))
    };
  });

  const unanswered = totalQuestionsAcrossQuiz - attemptedCount;
  if (Math.abs(score) < 1e-6) score = 0;
  totalPossible = parseFloat(totalPossible.toFixed(2));

  document.getElementById('res-total').textContent = totalQuestionsAcrossQuiz;
  document.getElementById('res-attempted').textContent = attemptedCount;
  document.getElementById('res-unanswered').textContent = unanswered;
  document.getElementById('res-correct').textContent = correctCount;
  document.getElementById('res-wrong').textContent = wrongCount;
  document.getElementById('res-score').textContent = score.toFixed(2);
  document.getElementById('res-total-marks').textContent = totalPossible.toFixed(2);
  updateResultAnalyticsUI(totalQuestionsAcrossQuiz, attemptedCount, correctCount, timeSpentPerQuestion, score, totalPossible);

  if (resultExamBadge) {
    const catName = categoryNames[selectedCategory] || selectedCategory.toUpperCase();
    const subName = selectedSubCategory.replace('_', ' ').toUpperCase();
    resultExamBadge.textContent = `${catName} - ${subName}`;
  }

  // Show/hide result logout button based on auth state
  if (resultLogoutBtn) {
    resultLogoutBtn.classList.toggle('hidden', !currentUser);
  }

  // Build the result data object
  const percentage = totalPossible > 0 ? Math.max(0, parseFloat(((score / totalPossible) * 100).toFixed(2))) : 0;
  const markingSummary = getExamMarkingSummary(selectedCategory, selectedSubCategory, SECTION_ORDER, selectedTestMeta);
  const resultData = {
    exam: selectedCategory,
    subCategory: selectedSubCategory,
    testId: selectedTestId || '',
    totalQuestions: totalQuestionsAcrossQuiz,
    attempted: attemptedCount,
    correct: correctCount,
    wrong: wrongCount,
    score: parseFloat(score.toFixed(2)),
    totalMarks: totalPossible,
    markingScheme: markingSummary.combinedText,
    percentage: percentage,
    sectionBreakdown: sectionBreakdown,
    timeSpentPerQuestion: timeSpentPerQuestion,
    quizState: quizState
  };

  // If logged in → save immediately. If offline or offline guest → save locally & queue sync. Otherwise show login modal.
  if (currentUser || offlineGuestSession || !nativeBridge.isNetworkOnline()) {
    saveResultToFirestore(resultData);
  } else {
    showLoginModal(resultData);
  }

  renderSectionBreakdown(sectionBreakdown);
  renderSolutionsReview();
}

// ── Render Section-Wise Marks Breakdown ──────────────
function renderSectionBreakdown(breakdown) {
  const container = document.getElementById('section-breakdown');
  if (!container) return;
  container.innerHTML = '';

  const heading = document.createElement('h3');
  heading.textContent = 'Section-Wise Breakdown';
  container.appendChild(heading);

  const grid = document.createElement('div');
  grid.className = 'section-breakdown-grid';

  SECTION_ORDER.forEach(secKey => {
    const data = breakdown[secKey];
    if (!data || data.total === 0) return;

    const item = document.createElement('div');
    item.className = 'section-break-item';
    item.innerHTML = `
          <div class="sb-name">${SECTION_NAMES[secKey] || secKey}</div>
          <div class="sb-score">${data.score}</div>
          <div class="sb-correct">(${data.correct} Correct)</div>
        `;
    grid.appendChild(item);
  });

  container.appendChild(grid);
}

// ── Format Explanation Text ────────────────────────────
function formatExplanation(text) {
  if (!text) return '';

  // Tokenize math blocks AND inline markdown images (![alt](url)) so regexes don't alter URLs
  const tokenRegex = /(!\[[^\]]*\]\([^)]+\)|\$\$[\s\S]*?\$\$|\$[\s\S]*?\$|\\\[[\s\S]*?\\\]|\\\([\s\S]*?\\\))/g;
  const tokens = text.split(tokenRegex);

  for (let i = 0; i < tokens.length; i++) {
    // Odd indices are protected blocks (math or markdown images)
    if (i % 2 === 1) {
      const mdImgMatch = tokens[i].match(/^!\[([^\]]*)\]\(([^)]+)\)$/);
      if (mdImgMatch) {
        const safeAlt = mdImgMatch[1].replace(/"/g, '&quot;');
        const safeUrl = mdImgMatch[2].trim();
        tokens[i] = `<img class="explanation-image" src="${safeUrl}" loading="lazy" decoding="async" alt="${safeAlt || 'Explanation illustration'}" />`;
      }
      continue;
    }
    if (i % 2 === 0) {
      let textPart = tokens[i];

      // Add line breaks before English & Hindi section keywords (avoid \b on Devanagari)
      textPart = textPart.replace(/(^|[\s।.,;()\-])((?:Given|Formula|Solution|Therefore|Ans|Answer|Note|दिया गया है|दिया है|प्रश्नानुसार|प्रश्न के अनुसार|प्रश्न से|सूत्र|हल|समाधान|व्याख्या|इसलिए|अतः|अतएव|सही उत्तर|उत्तर)\s*[:-]+)/gi, (_, prefix, kw) => `${prefix ? prefix.trimEnd() + '\n' : ''}**${kw.trim()}** `);

      // Put inline arrow derivations on their own step lines (before inserting HTML tags)
      textPart = textPart.replace(/\s*(=>|⇒)\s*/g, '\n⇒ ');

      // Style English/Hindi "Step N:" / "चरण N:" / "स्टेप N:" blocks
      textPart = textPart.replace(/(^|\s)((?:Step|चरण|स्टेप)\s*[-:]?\s*\d+\s*[:.।'-]?)/gi, (_, prefix, st) => `${prefix ? prefix.trimEnd() + '\n' : ''}<div style="margin-top: 8px; margin-bottom: 4px; font-weight: 700; color: var(--green); letter-spacing: 0.03em;">${st.trim()}</div>`);

      // Add line breaks after Hindi purna viram (। / ॥) and English full stops (preserve 1. 2. list numbers at line start)
      textPart = textPart.replace(/([।॥])\s+/g, '$1\n');
      textPart = textPart.replace(/\.\s+/g, (m, offset, full) => {
        const lineStart = full.lastIndexOf('\n', offset - 1) + 1;
        const beforeDot = full.slice(lineStart, offset);
        if (/^\s*\d{1,2}$/.test(beforeDot)) return m;
        return '.\n';
      });

      // Format math roots, comparisons, multiplication, exponents, and stacked fractions
      textPart = textPart
        .replace(/\bsqrt\s*\(\s*(\d+(?:\.\d+)?|[a-zA-Z])\s*\)/gi, '√$1')
        .replace(/\bsqrt\s*\(\s*([^()]+)\s*\)/gi, (_, inner) => `√(${inner.trim()})`)
        .replace(/<=/g, '≤')
        .replace(/>=/g, '≥')
        .replace(/!=/g, '≠')
        .replace(/(\d|[a-zA-Z]|%|\))\s*\*(?!\*)\s*(?=\d|[a-zA-Z]|\(|√)/g, '$1 × ')
        .replace(/([a-zA-Z0-9\)\]\?])\^(-?(?:\d+(?:\.\d+)?|[a-zA-Z]|\?))(?![a-zA-Z0-9])/g, '$1<sup>$2</sup>')
        .replace(/(\d+(?:\.\d+)?)\/(\d+(?:\.\d+)?)/g, '<span style="display: inline-flex; flex-direction: column; align-items: center; justify-content: center; vertical-align: middle; font-size: 0.85em; line-height: 1.1; margin: 0 4px;"><span style="border-bottom: 1.5px solid currentColor; width: 100%; text-align: center; padding-bottom: 1px;">$1</span><span style="padding-top: 1px;">$2</span></span>');

      tokens[i] = textPart;
    }
  }

  let formattedText = tokens.join('');

  return formattedText.split('\n').map(line => {
    const trimmed = line.trim();
    // Replace **keyword** with styled span if needed, but simple bold is fine too
    let processedLine = line.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>');
    if (trimmed.startsWith('*') && !trimmed.startsWith('**')) {
      return `<div class="expl-bullet">${processedLine.replace(/^\s*\*+\s*/, '')}</div>`;
    }
    return processedLine;
  }).join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

function getExplanationContent(q, applyLang) {
  const text = typeof q.explanation === 'object'
    ? (q.explanation[applyLang] || q.explanation['en'] || q.explanation['hi'] || q.explanation['as'] || q.explanation['bn'] || q.explanation['brx'] || '')
    : (q.explanation || '');
  const langImg = q.explanationImages
    ? (q.explanationImages[applyLang] || q.explanationImages['en'] || q.explanationImages['hi'] || '')
    : '';
  const imgUrl = (langImg || q.explanationImageUrl || '').trim();
  const bodyParts = [];
  if (text && String(text).trim()) bodyParts.push(formatExplanation(text));
  if (imgUrl) {
    bodyParts.push(`<img class="explanation-image" src="${imgUrl}" loading="lazy" decoding="async" alt="Explanation illustration" />`);
  }
  return {
    hasContent: bodyParts.length > 0,
    html: bodyParts.join('')
  };
}

function syncQuizAndResultLanguageDropdowns(category) {
  const availableLangs = new Set(['en']);
  Object.values(allQuestionsBySection).forEach(questionsArr => {
    questionsArr.forEach(q => {
      if (typeof q.question === 'object') {
        if (q.question['hi'] && q.question['hi'].trim() !== '') availableLangs.add('hi');
        if (q.question['as'] && q.question['as'].trim() !== '') availableLangs.add('as');
        if (q.question['bn'] && q.question['bn'].trim() !== '') availableLangs.add('bn');
        if (q.question['brx'] && q.question['brx'].trim() !== '') availableLangs.add('brx');
      }
    });
  });

  syncLanguageDropdownsForCategory(
    category,
    ['inst-lang-select', 'live-lang-toggle', 'result-lang-toggle'],
    availableLangs
  );
}

function closeResultPalette() {
  const panel = document.getElementById('result-palette-panel');
  const btn = document.getElementById('result-palette-toggle-btn');
  if (panel) panel.classList.add('hidden');
  if (btn) {
    btn.classList.remove('active');
    btn.setAttribute('aria-expanded', 'false');
  }
}

function toggleResultPalette() {
  const panel = document.getElementById('result-palette-panel');
  const btn = document.getElementById('result-palette-toggle-btn');
  if (!panel) return;
  const willOpen = panel.classList.contains('hidden');
  panel.classList.toggle('hidden', !willOpen);
  if (btn) {
    btn.classList.toggle('active', willOpen);
    btn.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
  }
  if (willOpen) {
    const activeTab = document.querySelector('#solutions-review-body .review-tab-btn.active');
    const activeSec = activeTab ? activeTab.dataset.sec : SECTION_ORDER.find(s => (allQuestionsBySection[s] || []).length > 0);
    if (activeSec) renderResultPalette(activeSec);
  }
}

function renderResultPalette(secKey) {
  const grid = document.getElementById('result-palette-grid');
  const titleEl = document.getElementById('result-palette-title');
  if (!grid || !secKey) return;

  grid.innerHTML = '';

  const questionsArr = allQuestionsBySection[secKey] || [];
  const stateArr = quizState[secKey] || [];
  if (titleEl) {
    titleEl.textContent = `${SECTION_NAMES[secKey] || secKey} Palette`;
  }

  questionsArr.forEach((_, idx) => {
    const state = stateArr[idx];
    const isAnswered = state && state.status === 'answered';
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'palette-btn';
    btn.textContent = idx + 1;

    if (isAnswered) {
      btn.classList.add(state.isCorrect ? 'answered' : 'skipped');
    }

    btn.addEventListener('click', () => {
      const card = document.getElementById(`review-card-${secKey}-${idx}`);
      if (card) {
        card.scrollIntoView({ behavior: 'smooth', block: 'center' });
        card.classList.remove('review-card-highlight');
        void card.offsetWidth;
        card.classList.add('review-card-highlight');
        setTimeout(() => card.classList.remove('review-card-highlight'), 1400);
      }
    });

    grid.appendChild(btn);
  });
}

const SAVED_BOOKMARKS_KEY = 'mockola_saved_questions';

function getSavedBookmarks() {
  try {
    const raw = localStorage.getItem(SAVED_BOOKMARKS_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch (_) {
    return [];
  }
}

function saveSavedBookmarks(list) {
  try {
    localStorage.setItem(SAVED_BOOKMARKS_KEY, JSON.stringify((list || []).slice(0, 200)));
  } catch (_) { }
}

function buildQuestionBookmarkKey(exam, testId, secKey, idx, qObj) {
  return `${exam || 'exam'}_${testId || 'test'}_${secKey || 'sec'}_${(qObj && qObj.id) ? qObj.id : idx}`;
}

function isQuestionBookmarked(bmKey) {
  return getSavedBookmarks().some(item => item.key === bmKey);
}

function syncBookmarksCountBadge() {
  const countEl = document.getElementById('mr-bookmarks-count');
  if (countEl) countEl.textContent = String(getSavedBookmarks().length);
}

function toggleQuestionBookmark(secKey, idx, btnEl) {
  const qArr = allQuestionsBySection[secKey] || [];
  const q = qArr[idx];
  if (!q) return;

  const bmKey = buildQuestionBookmarkKey(selectedCategory, selectedTestId, secKey, idx, q);
  const existing = getSavedBookmarks();
  const foundIdx = existing.findIndex(item => item.key === bmKey);

  if (foundIdx >= 0) {
    existing.splice(foundIdx, 1);
    saveSavedBookmarks(existing);
    if (btnEl) {
      btnEl.classList.remove('is-saved');
      btnEl.textContent = '☆ Save';
    }
    showToast('Removed from Saved Questions.', 'info');
  } else {
    let applyLang = selectedMockTestLanguage;
    if (q.section === 'hindi') applyLang = 'hi';
    if (q.section === 'english') applyLang = 'en';
    const qText = typeof q.question === 'object'
      ? (q.question[applyLang] || q.question.en || q.question.hi || q.question.as || q.question.bn || q.question.brx || '')
      : String(q.question || '');
    const strippedQ = qText.replace(/^\s*Q\.?\s*\d+\s*[:.)-]?\s*/i, '');
    const optTexts = (q.options || []).map(opt => typeof opt === 'object'
      ? (opt[applyLang] || opt.en || opt.hi || opt.as || opt.bn || opt.brx || '')
      : String(opt || ''));
    const correctIdx = OPTION_KEYS.indexOf(String(q.answer || '').toLowerCase());
    const explInfo = getExplanationContent(q, applyLang);

    existing.unshift({
      key: bmKey,
      exam: selectedCategory,
      examName: categoryNames[selectedCategory] || selectedCategory.toUpperCase(),
      subCategory: selectedSubCategory || '',
      testId: selectedTestId || '',
      testName: selectedTestTitle || selectedTestId || 'Practice Test',
      section: secKey,
      sectionName: SECTION_NAMES[secKey] || secKey,
      questionText: strippedQ,
      options: optTexts,
      correctIdx,
      explanationHtml: explInfo.hasContent ? explInfo.html : '',
      savedAt: Date.now()
    });
    saveSavedBookmarks(existing);
    if (btnEl) {
      btnEl.classList.add('is-saved');
      btnEl.textContent = '★ Saved';
    }
    showToast('Question saved for revision!', 'success');
  }
  syncBookmarksCountBadge();
}

function removeSavedBookmark(bmKey) {
  const next = getSavedBookmarks().filter(item => item.key !== bmKey);
  saveSavedBookmarks(next);
  syncBookmarksCountBadge();
  renderSavedBookmarksList();
}

function toggleBookmarkAnswer(bmKey, btnEl) {
  const ansBox = document.getElementById(`bm-ans-${bmKey}`);
  if (!ansBox) return;
  const open = ansBox.classList.toggle('hidden') === false;
  if (btnEl) btnEl.textContent = open ? 'Hide Answer' : 'Show Answer';
}

function computeMyResultsSummary(results) {
  if (!Array.isArray(results) || results.length === 0) {
    return null;
  }
  let pctSum = 0;
  let bestPct = 0;
  let totCorrect = 0;
  let totAttempted = 0;
  const secStats = {};

  results.forEach(r => {
    const tQ = Number(r.totalQuestions) || 0;
    const sc = Number(r.score) || 0;
    const scheme = getMarkingScheme(r.exam, r.subCategory);
    const maxM = Number(r.totalMarks) || (tQ * scheme.positive);
    const rawPct = r.percentage != null ? parseFloat(r.percentage) : (maxM > 0 ? (sc / maxM) * 100 : 0);
    const pct = Math.max(0, Math.min(100, Number.isFinite(rawPct) ? rawPct : 0));
    pctSum += pct;
    if (pct > bestPct) bestPct = pct;
    totCorrect += Number(r.correct) || 0;
    totAttempted += Number(r.attempted) || 0;

    if (r.sectionBreakdown && typeof r.sectionBreakdown === 'object') {
      Object.entries(r.sectionBreakdown).forEach(([secKey, bd]) => {
        if (!bd || !bd.total) return;
        if (!secStats[secKey]) secStats[secKey] = { correct: 0, attempted: 0, total: 0 };
        secStats[secKey].correct += Number(bd.correct) || 0;
        secStats[secKey].attempted += Number(bd.attempted) || 0;
        secStats[secKey].total += Number(bd.total) || 0;
      });
    }
  });

  const avgPct = pctSum / results.length;
  const avgAcc = totAttempted > 0 ? (totCorrect / totAttempted) * 100 : 0;

  let strongest = null;
  let weakest = null;
  Object.entries(secStats).forEach(([secKey, st]) => {
    if (st.total < 1) return;
    const acc = st.attempted > 0 ? (st.correct / st.attempted) * 100 : 0;
    const label = SECTION_NAMES[secKey] || secKey;
    if (!strongest || acc > strongest.acc) strongest = { label, acc };
    if (!weakest || acc < weakest.acc) weakest = { label, acc };
  });

  return {
    totalTests: results.length,
    avgPct,
    bestPct,
    avgAcc,
    strongest,
    weakest
  };
}

function renderMyResultsTrends(results) {
  const box = document.getElementById('my-results-trends');
  if (!box) return;
  const summary = computeMyResultsSummary(results);
  if (!summary) {
    box.classList.add('hidden');
    box.innerHTML = '';
    return;
  }

  let focusHtml = '';
  if (summary.strongest && summary.weakest && summary.strongest.label !== summary.weakest.label) {
    focusHtml = `
      <div class="mr-weak-banner">
        <span>💪 Strongest: <strong>${cbtEscapeHtml(summary.strongest.label)} (${Math.round(summary.strongest.acc)}% acc)</strong></span>
        <span>🎯 Focus Next: <strong>${cbtEscapeHtml(summary.weakest.label)} (${Math.round(summary.weakest.acc)}% acc)</strong></span>
      </div>
    `;
  }

  box.innerHTML = `
    <div class="mr-trend-grid">
      <div class="mr-trend-box"><span class="mr-trend-val">${summary.totalTests}</span><span class="mr-trend-lbl">Tests Taken</span></div>
      <div class="mr-trend-box"><span class="mr-trend-val">${summary.avgPct.toFixed(1)}%</span><span class="mr-trend-lbl">Avg Score</span></div>
      <div class="mr-trend-box"><span class="mr-trend-val">${summary.bestPct.toFixed(1)}%</span><span class="mr-trend-lbl">Best Score</span></div>
      <div class="mr-trend-box"><span class="mr-trend-val">${Math.round(summary.avgAcc)}%</span><span class="mr-trend-lbl">Avg Accuracy</span></div>
    </div>
    ${focusHtml}
  `;
  box.classList.remove('hidden');
}

function renderSavedBookmarksList() {
  const listEl = document.getElementById('my-results-bookmarks');
  if (!listEl) return;
  const saved = getSavedBookmarks();
  syncBookmarksCountBadge();

  if (saved.length === 0) {
    listEl.innerHTML = `
      <div class="my-results-empty">
        <div class="empty-icon">☆</div>
        <h3>No Saved Questions Yet</h3>
        <p>Tap <strong>☆ Save</strong> on any question in Solutions Review after finishing a test to build your personal revision bank.</p>
      </div>
    `;
    return;
  }

  listEl.innerHTML = '';
  saved.forEach((item, i) => {
    const card = document.createElement('div');
    card.className = 'bookmark-card';
    const safeDomId = `bm_${i}`;
    const ansLabel = item.correctIdx >= 0 && OPTION_LABELS[item.correctIdx]
      ? `${OPTION_LABELS[item.correctIdx]}) ${item.options[item.correctIdx] || ''}`
      : 'See solution';

    card.innerHTML = `
      <div class="bookmark-card-head">
        <span class="bookmark-card-tag">${cbtEscapeHtml(item.examName)} · ${cbtEscapeHtml(item.sectionName)}</span>
        <button type="button" class="bookmark-q-btn is-saved" data-remove-key="${cbtEscapeHtml(item.key)}">★ Remove</button>
      </div>
      <div class="bookmark-card-q">${formatMathText(item.questionText)}</div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;">
        <button type="button" class="offline-pill-btn" data-toggle-bm="${safeDomId}">Show Answer</button>
      </div>
      <div class="bookmark-ans-box hidden" id="bm-ans-${safeDomId}">
        <div><strong>Answer:</strong> ${formatMathText(ansLabel)}</div>
        ${item.explanationHtml ? `<div style="margin-top:6px;">${item.explanationHtml}</div>` : ''}
      </div>
    `;

    card.querySelector('[data-remove-key]')?.addEventListener('click', () => removeSavedBookmark(item.key));
    card.querySelector('[data-toggle-bm]')?.addEventListener('click', function () {
      toggleBookmarkAnswer(safeDomId, this);
    });
    listEl.appendChild(card);
  });
}

function switchMyResultsTab(tab) {
  const histTab = document.getElementById('mr-tab-history');
  const bmTab = document.getElementById('mr-tab-bookmarks');
  const trendsEl = document.getElementById('my-results-trends');
  const listEl = document.getElementById('my-results-list');
  const emptyEl = document.getElementById('my-results-empty');
  const bmEl = document.getElementById('my-results-bookmarks');

  const isBookmarks = tab === 'bookmarks';
  if (histTab) histTab.classList.toggle('active', !isBookmarks);
  if (bmTab) bmTab.classList.toggle('active', isBookmarks);

  if (isBookmarks) {
    if (trendsEl) trendsEl.classList.add('hidden');
    if (listEl) listEl.classList.add('hidden');
    if (emptyEl) emptyEl.classList.add('hidden');
    if (bmEl) {
      bmEl.classList.remove('hidden');
      renderSavedBookmarksList();
    }
  } else {
    if (bmEl) bmEl.classList.add('hidden');
    if (listEl) listEl.classList.remove('hidden');
    if (trendsEl && trendsEl.innerHTML.trim()) trendsEl.classList.remove('hidden');
    if (emptyEl && listEl && listEl.children.length === 0) emptyEl.classList.remove('hidden');
  }
}

// ── Render Solutions Review ───────────────────────────
function renderSolutionsReview() {
  const container = document.getElementById('solutions-review-body') || document.getElementById('solutions-container');
  if (!container) return;

  const prevActiveBtn = container.querySelector('.review-tab-btn.active');
  const prevActiveSec = prevActiveBtn ? prevActiveBtn.dataset.sec : null;

  container.innerHTML = '';

  const resultLangToggle = document.getElementById('result-lang-toggle');
  if (resultLangToggle) {
    resultLangToggle.value = selectedMockTestLanguage;
  }

  const optionLabels = OPTION_LABELS;
  const optionKeys = OPTION_KEYS;

  const tabsContainer = document.createElement('div');
  tabsContainer.className = 'review-tabs';
  container.appendChild(tabsContainer);

  const validSections = SECTION_ORDER.filter(secKey => (allQuestionsBySection[secKey] || []).length > 0);
  const activeSecKey = (prevActiveSec && validSections.includes(prevActiveSec)) ? prevActiveSec : validSections[0];

  SECTION_ORDER.forEach(secKey => {
    const questionsArr = allQuestionsBySection[secKey] || [];
    const stateArr = quizState[secKey] || [];

    if (questionsArr.length > 0) {
      const isActive = (secKey === activeSecKey);
      const tabBtn = document.createElement('button');
      tabBtn.className = `review-tab-btn ${isActive ? 'active' : ''}`;
      tabBtn.dataset.sec = secKey;
      tabBtn.textContent = SECTION_NAMES[secKey] || secKey;
      tabBtn.onclick = () => {
        document.querySelectorAll('.review-tab-btn').forEach(btn => btn.classList.remove('active'));
        document.querySelectorAll('.review-tab-content').forEach(content => content.classList.remove('active'));
        tabBtn.classList.add('active');
        document.getElementById(`review-content-${secKey}`).classList.add('active');
        renderResultPalette(secKey);
      };
      tabsContainer.appendChild(tabBtn);

      const tabContent = document.createElement('div');
      tabContent.className = `review-tab-content ${isActive ? 'active' : ''}`;
      tabContent.id = `review-content-${secKey}`;

      questionsArr.forEach((q, idx) => {
        const state = stateArr[idx];
        const isAnswered = state && state.status === 'answered';
        const userSelectedIdx = state ? state.selectedIdx : -1;

        const correctKey = String(q.answer || '').toLowerCase();
        const correctIdx = optionKeys.indexOf(correctKey);

        const card = document.createElement('div');
        card.className = 'review-card';
        card.id = `review-card-${secKey}-${idx}`;

        let statusHtml = '';
        if (!isAnswered) {
          statusHtml = `<span class="review-status-label not-attempted">Not Attempted</span>`;
        } else if (state.isCorrect) {
          statusHtml = `<span class="review-status-label correct">✓ Correct</span>`;
        } else {
          statusHtml = `<span class="review-status-label wrong">✗ Wrong</span>`;
        }

        let applyLang = selectedMockTestLanguage;
        if (q.section === 'hindi') applyLang = 'hi';
        if (q.section === 'english') applyLang = 'en';

        // Fallback chain: selected lang → English → Hindi → others
        const questionLangText = typeof q.question === 'object' ? (q.question[applyLang] || q.question['en'] || q.question['hi'] || q.question['as'] || q.question['bn'] || q.question['brx'] || '') : q.question;
        const explanationInfo = getExplanationContent(q, applyLang);

        let optionsHtml = '';
        q.options.forEach((opt, optIdx) => {
          let optClass = 'review-opt';
          let icon = optionLabels[optIdx];

          if (optIdx === correctIdx) {
            optClass += ' is-correct';
            icon = '✓';
          } else if (isAnswered && optIdx === userSelectedIdx) {
            optClass += ' is-wrong';
            icon = '✗';
          }

          let applyLangOpt = selectedMockTestLanguage;
          if (q.section === 'hindi') applyLangOpt = 'hi';
          if (q.section === 'english') applyLangOpt = 'en';

          // Fallback chain: selected lang → English → Hindi → others
          const optionLangText = typeof opt === 'object' ? (opt[applyLangOpt] || opt['en'] || opt['hi'] || opt['as'] || opt['bn'] || opt['brx'] || '') : opt;

          optionsHtml += `
                <div class="${optClass}">
                  <div class="review-opt-icon">${icon}</div>
                  <span>${formatMathText(optionLangText)}</span>
                </div>
              `;
          // Insert explanation toggle button + hidden content after the correct option
          if (optIdx === correctIdx && explanationInfo.hasContent) {
            const explId = `expl-${secKey}-${idx}`;
            optionsHtml += `
                  <button type="button" class="explanation-toggle-btn" onclick="toggleExplanation('${explId}', this)">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"></polyline></svg>
                    View Explanation
                  </button>
                  <div class="review-explanation" id="${explId}"><strong>Explanation</strong>
${explanationInfo.html}</div>
                `;
          }
        });

        // Get time spent for this question
        const qTime = (timeSpentPerQuestion[secKey] && timeSpentPerQuestion[secKey][idx] !== undefined)
          ? timeSpentPerQuestion[secKey][idx] : 0;
        const timeHtml = qTime > 0
          ? `<span class="time-spent-badge"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/></svg>${qTime}s</span>`
          : '';

        const strippedReviewQ = String(questionLangText || '').replace(/^\s*Q\.?\s*\d+\s*[:.)-]?\s*/i, '');
        const bmKey = buildQuestionBookmarkKey(selectedCategory, selectedTestId, secKey, idx, q);
        const isBm = isQuestionBookmarked(bmKey);
        const bmBtnHtml = `<button type="button" class="bookmark-q-btn ${isBm ? 'is-saved' : ''}" onclick="toggleQuestionBookmark('${secKey}', ${idx}, this)" title="Save question for revision">${isBm ? '★ Saved' : '☆ Save'}</button>`;
        card.innerHTML = `
              <div class="review-card-top">
                <div class="review-card-meta-left">${statusHtml}${timeHtml}</div>
                ${bmBtnHtml}
              </div>
              <div class="review-question">Q.${idx + 1}:&nbsp; ${formatMathText(strippedReviewQ)}</div>
              <div class="review-options">
                ${optionsHtml}
              </div>
            `;

        tabContent.appendChild(card);
      });

      container.appendChild(tabContent);
    }
  });

  if (activeSecKey) {
    renderResultPalette(activeSecKey);
  }

  ensureMathJax().then(() => {
    if (window.MathJax && window.MathJax.typesetPromise) {
      window.MathJax.typesetPromise().catch(err => console.warn('MathJax typeset failed:', err));
    }
  });
}

// ── Exams that support Regional languages ─────────────
const REGIONAL_LANG_ALLOWED_EXAMS = ['ssc_gd', 'assam_police', 'weekly_quiz', 'adre', 'apsc_cce', 'assam_tet'];
const BODO_ALLOWED_EXAMS = ['assam_police', 'adre', 'apsc_cce', 'assam_tet'];
const LANGUAGE_SELECT_CACHE = new Map();

function isLanguageAllowedForCategory(lang, category) {
  if (!lang || lang === 'en') return true;
  if (lang === 'hi' || lang === 'en_hi') return category !== 'assam_police';
  if (lang === 'as' || lang === 'bn') return REGIONAL_LANG_ALLOWED_EXAMS.includes(category);
  if (lang === 'brx') {
    if (String(category || '').startsWith('ssc_')) return false;
    return BODO_ALLOWED_EXAMS.includes(category);
  }
  return false;
}

/**
 * Detach/restore <option> nodes per category so disallowed languages (like Bodo on SSC)
 * never appear even in mobile/iOS native <select> pickers.
 */
function syncLanguageDropdownsForCategory(category, selectIds, availableLangs = null) {
  if (!isLanguageAllowedForCategory(selectedMockTestLanguage, category)) {
    selectedMockTestLanguage = 'en';
  }
  if (availableLangs) {
    const checkLang = selectedMockTestLanguage === 'en_hi' ? 'hi' : selectedMockTestLanguage;
    if (!availableLangs.has(checkLang)) {
      selectedMockTestLanguage = 'en';
    }
  }

  selectIds.forEach(id => {
    const selectEl = document.getElementById(id);
    if (!selectEl) return;

    if (!LANGUAGE_SELECT_CACHE.has(id)) {
      LANGUAGE_SELECT_CACHE.set(id, Array.from(selectEl.options));
    }
    const baseOptions = LANGUAGE_SELECT_CACHE.get(id);
    const currentValue = selectEl.value;

    selectEl.innerHTML = '';
    baseOptions.forEach(opt => {
      const val = opt.value;
      const allowedByCategory = isLanguageAllowedForCategory(val, category);
      const availKey = val === 'en_hi' ? 'hi' : val;
      const allowedByQuestions = !availableLangs || availableLangs.has(availKey);

      if (allowedByCategory && allowedByQuestions) {
        opt.hidden = false;
        opt.disabled = false;
        opt.style.display = '';
        selectEl.appendChild(opt);
      }
    });

    selectEl.disabled = false;
    selectEl.title = '';

    const desired = availableLangs ? selectedMockTestLanguage : currentValue;
    const stillValid = Array.from(selectEl.options).some(o => o.value === desired);
    selectEl.value = stillValid ? desired : 'en';

    if (availableLangs) {
      selectedMockTestLanguage = selectEl.value || 'en';
    }
  });
}

// ── Category Select Handler ──────────────────────────
function selectCategory(category, btn, options = {}) {
  const cards = document.querySelectorAll('.category-card');
  cards.forEach(c => c.classList.remove('selected'));

  if (btn) {
    btn.classList.add('selected');
    pushUrlState(category, null, null);
  } else {
    const targetBtn = Array.from(cards).find(c => c.getAttribute('onclick') && c.getAttribute('onclick').includes(`'${category}'`));
    if (targetBtn) targetBtn.classList.add('selected');
  }

  selectedCategory = category;
  if (!options.skipRecent) {
    recordRecentVisit({ exam: category });
  }

  syncLanguageDropdownsForCategory(category, [
    'inst-lang-select',
    'live-lang-toggle',
    'result-lang-toggle',
    'study-lang-toggle'
  ]);

  if (subExamBadge) {
    subExamBadge.textContent = categoryNames[category] || category.toUpperCase();
  }

  const metaInfo = CATEGORY_META[category] || {
    title: `${categoryNames[category] || category.toUpperCase()} Free Mock Tests`,
    desc: `Practice free online ${categoryNames[category] || category.toUpperCase()} mock tests with real exam timers, negative marking, and instant detailed scoring.`
  };
  const subTitleEl = document.getElementById('sub-screen-title');
  const subDescEl = document.getElementById('sub-screen-desc');
  if (subTitleEl) {
    subTitleEl.textContent = isStudyMode
      ? `${categoryNames[category] || category.toUpperCase()} Study Mode`
      : metaInfo.title;
  }
  if (subDescEl) {
    subDescEl.textContent = isStudyMode
      ? `Browse ${categoryNames[category] || category.toUpperCase()} practice questions with instant answers and explanations.`
      : metaInfo.desc;
  }
  updatePageSeo(
    `${metaInfo.title} | MockOla by NJ Hub`,
    metaInfo.desc
  );

  startScreen.classList.add('hidden');
  if (subScreen) {
    if (hasPostSubCategories(category)) {
      subScreen.classList.remove('hidden');
      const subSearchInput = document.getElementById('sub-search-input');
      if (subSearchInput) subSearchInput.value = '';
      renderSubCategoryGrid(category);
    } else {
      subScreen.classList.add('hidden');
      if (!options.skipAutoLoad) {
        selectedSubCategory = 'all';
        loadTestsDynamically(category, 'all');
      }
      return;
    }
  }

  // Update info chips based on mode
  const infoChips = document.querySelector('.sub-category-info-chips');
  if (isStudyMode && infoChips) {
    infoChips.innerHTML = `
          <div class="study-info-chips">
            <span class="study-info-chip">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/></svg>
              Study Mode
            </span>
            <span class="study-info-chip">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/></svg>
              No Timer
            </span>
            <span class="study-info-chip">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
              No Scoring
            </span>
          </div>
        `;
  } else if (infoChips && !isStudyMode) {
    const previewSecs = category === 'ssc_mts' ? ['reasoning', 'gk'] : [];
    const markingSummary = getExamMarkingSummary(category, '', previewSecs);
    let correctChipText = markingSummary.correctChip;
    let wrongChipText = markingSummary.wrongChip;
    if (category === 'assam_police') {
      correctChipText = '+0.5 Correct (SI: +1)';
      wrongChipText = 'No Negative (SI: −0.5)';
    }
    // Restore default mock test info chips
    infoChips.innerHTML = `
          <span class="chip accent">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10" /><path d="M12 6v6l4 2" /></svg>
            <span id="time-chip">15 Minutes</span>
          </span>
          <span class="chip">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 11l3 3L22 4" /><path d="M21 12v7a2 2 0 01-2 2H5a2 2 0 01-2-2V5a2 2 0 012-2h11" /></svg>
            <span id="questions-chip">0 Questions</span>
          </span>
          <span class="chip green">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12" /></svg>
            ${correctChipText}
          </span>
          <span class="chip red">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" /></svg>
            ${wrongChipText}
          </span>
        `;
  }

  // Update timer display dynamically from official exam structure rules
  const timeChip = document.getElementById('time-chip');
  const catStruct = getExamStructureConfig(category);
  TIME_PER_SECTION = catStruct.sectionDurationSeconds;
  if (timeChip) timeChip.textContent = catStruct.chipTimeLabel;

  // Update count asynchronously without blocking the UI
  updateQuestionCount(category).catch(console.error);
}

// ── Update Question Count (in Background) ─────────────
async function updateQuestionCount(category) {
  let currentQChip = document.getElementById('questions-chip');
  if (currentQChip) {
    currentQChip.textContent = 'Loading...';
  }
  try {
    const q = query(collection(db, 'questions'), where('exam', '==', category));
    const snapshot = await getCountFromServer(q);
    const count = snapshot.data().count;
    currentQChip = document.getElementById('questions-chip');
    if (currentQChip) {
      currentQChip.textContent = `${count} Questions`;
    }
  } catch (err) {
    console.error('Error counting questions:', err);
    currentQChip = document.getElementById('questions-chip');
    if (currentQChip) {
      currentQChip.textContent = '? Questions';
    }
  }
}

const DEFAULT_PAGE_TITLE = 'MockOla by NJ Hub — Free ADRE, Assam Police, SSC & RRB Mock Tests';
const DEFAULT_PAGE_DESC = 'Practice free timed CBT mock tests and 2023–2026 previous year shift papers for 2027 ADRE Grade 3 & 4, Assam Police, APSC, SSC GD, CGL, and RRB NTPC on MockOla.';

function updatePageSeo(title, desc) {
  if (title) document.title = title;
  const metaDesc = document.querySelector('meta[name="description"]');
  if (metaDesc && desc) metaDesc.setAttribute('content', desc);
}

const CATEGORY_META = {
  banking: {
    title: 'Banking Free Mock Tests',
    desc: 'Practice free online mock tests for RRB Clerk, RRB PO, IBPS PO, IBPS Clerk, IBPS SO, SBI PO, SBI Clerk, RBI Grade A/B & RBI Assistant. Instant results with detailed scoring.'
  },
  railways: {
    title: 'Railways (RRB) Free Mock Tests',
    desc: 'Practice free CBT mock tests for RRB NTPC, RRB Group D, RRB ALP, RRB Technician & Isolated Categories with real exam timing and negative marking.'
  },
  ssc_cgl: {
    title: 'SSC CGL Free Mock Tests',
    desc: 'Practice SSC Combined Graduate Level (CGL) Tier-I & Tier-II full mock tests, subject-wise quizzes, and previous year shift papers with instant scoring.'
  },
  ssc_chsl: {
    title: 'SSC CHSL Free Mock Tests',
    desc: 'Practice SSC Combined Higher Secondary Level (10+2) mock tests, sectional quizzes, and previous year papers with timer and negative marking.'
  },
  ssc_mts: {
    title: 'SSC MTS & Havaldar Free Mock Tests',
    desc: 'Practice SSC Multi-Tasking Staff (MTS) Session-I & Session-II free mock tests and previous year shift questions.'
  },
  ssc_cpo: {
    title: 'SSC CPO Free Mock Tests',
    desc: 'Practice SSC Sub-Inspector (CPO) Paper-I & Paper-II mock tests, speed boosters, and previous year question sets.'
  },
  ssc_gd: {
    title: 'SSC GD Constable Free Mock Tests',
    desc: 'Practice SSC GD Constable full-length mock tests and subject-wise practice sets in English, Hindi, Assamese & Bengali.'
  },
  upsc: {
    title: 'UPSC Civil Services Free Mock Tests',
    desc: 'Practice UPSC Prelims General Studies mock tests, subject-wise MCQs, and previous year papers with detailed analysis.'
  },
  agniveer: {
    title: 'Agniveer Free Mock Tests',
    desc: 'Practice Indian Army, Navy & Air Force Agniveer mock tests and subject-wise timed practice sets.'
  },
  adre: {
    title: 'ADRE Grade 3 & 4 Free Mock Tests',
    desc: 'Practice Assam Direct Recruitment (ADRE) Class III & IV mock tests covering Assam GK, Maths, Reasoning, and English.'
  },
  apsc_cce: {
    title: 'APSC CCE Free Mock Tests',
    desc: 'Practice Assam Public Service Commission (APSC) Prelims GS & CSAT mock tests with Assam-specific current affairs.'
  },
  assam_tet: {
    title: 'Assam TET Free Mock Tests',
    desc: 'Practice Assam Teacher Eligibility Test (LP & UP) Child Development, Pedagogy, English, Assamese, and Maths mock tests.'
  },
  assam_police: {
    title: 'Assam Police (SI & Constable) Free Mock Tests',
    desc: 'Practice Assam Police AB/UB Constable & Sub-Inspector full mock tests and previous year OMR papers with instant scoring.'
  },
  weekly_quiz: {
    title: 'Weekly Quiz — Quick Subject Drills',
    desc: 'Rapid 15-minute weekly quizzes across Current Affairs, Assam GK, Maths, Reasoning, English & GS — refreshed every Sunday.'
  }
};

const CATEGORY_GROUP_META = {
  ssc: '🏛️ SSC Exams (Staff Selection Commission)',
  state: '🏔️ State Exams',
  upsc_psc: '⚖️ UPSC & State PSC'
};

function openCategoryGroup(groupKey) {
  const hubGrid = document.getElementById('category-hub-grid');
  const panel = document.getElementById('category-group-panel');
  const titleEl = document.getElementById('category-group-panel-title');
  const labelEl = document.getElementById('category-section-label');
  if (!hubGrid || !panel) return;

  hubGrid.classList.add('hidden');
  panel.classList.remove('hidden');
  if (labelEl) labelEl.classList.add('hidden');
  if (titleEl) titleEl.textContent = CATEGORY_GROUP_META[groupKey] || 'Select Exam';

  panel.querySelectorAll('.category-group[data-group]').forEach(group => {
    group.classList.toggle('hidden', group.dataset.group !== groupKey);
  });
}

function closeCategoryGroup() {
  const hubGrid = document.getElementById('category-hub-grid');
  const panel = document.getElementById('category-group-panel');
  const labelEl = document.getElementById('category-section-label');
  if (!hubGrid || !panel) return;

  panel.classList.add('hidden');
  hubGrid.classList.remove('hidden');
  if (labelEl) labelEl.classList.remove('hidden');
  panel.querySelectorAll('.category-group[data-group]').forEach(group => {
    group.classList.add('hidden');
  });
}

function openExamPost(exam, sub) {
  if (!exam) return;
  selectedCategory = exam;
  selectedSubCategory = sub || '';
  selectCategory(exam, null, { skipRecent: true });
  if (sub) {
    selectSubCategory(sub);
  }
}

// ── Back Button Action ────────────────────────────────
function goBackToCategories() {
  updatePageSeo(DEFAULT_PAGE_TITLE, DEFAULT_PAGE_DESC);
  pushUrlState(null, null, null);
  initFromURL(true);
}

// ── Render Sub-Category Grid Dynamically ────────────
const SUB_CATEGORIES = {
  weekly_quiz: [
    { key: 'weekly_ca', icon: '🗞️', name: 'Current Affairs', desc: 'National & World News', keywords: 'weekly current affairs national international appointments awards sports schemes' },
    { key: 'assam_ne_ca', icon: '🏔️', name: 'Assam & NE Pulse', desc: 'State News & Bihu GK', keywords: 'assam northeast current affairs static gk cabinet schemes bihu cultural festivals parks apsc adre' },
    { key: 'math', icon: '➗', name: 'Maths Speed Drill', desc: 'DI, Series & Profit', keywords: 'quant mathematics math numerical ability simplification number series percentage profit loss di' },
    { key: 'reasoning', icon: '🧠', name: 'Reasoning Sprint', desc: 'Puzzles & Speed Sets', keywords: 'reasoning ability seating syllogism coding decoding blood relations direction sense speed booster' },
    { key: 'english', icon: '🔤', name: 'English Booster', desc: 'RC, Cloze & Errors', keywords: 'general english reading comprehension rc cloze test error spotting idioms synonyms antonyms' },
    { key: 'hindi', icon: '✍️', name: 'Hindi Booster', desc: 'Vyakaran, Muhavare & Vocab', keywords: 'general hindi samanya hindi vyakaran muhavare sandhi samas vilom paryayvachi ssc gd' },
    { key: 'gk', icon: '🏆', name: 'GS Mega Quiz', desc: 'History, Polity, Geo, Sci & Eco', keywords: 'weekly gs mega quiz general knowledge general studies combined gk history polity geography science economy' },
    { key: 'general_science', icon: '🔬', name: 'NCERT Science', desc: 'Physics, Chem & Bio', keywords: 'general science ncert class 8 9 10 physics chemistry biology rrb ntpc group d ssc gd adre' },
    { key: 'banking_awareness', icon: '🏦', name: 'Banking & RBI', desc: 'Repo Rate & Finance', keywords: 'banking financial awareness rbi circulars repo rate banking terms npa ibps sbi rrb' },
    { key: 'computer', icon: '💻', name: 'Computer Quiz', desc: 'Office, Cyber & DBMS', keywords: 'computer knowledge awareness ms office shortcuts networking cybersecurity dbms hardware software' }
  ],
  banking: [
    { key: 'rrb_clerk', icon: '🌾', name: 'RRB Clerk (IBPS RRB)', desc: 'Office Assistant Free Mock Test', keywords: 'ibps rrb clerk office assistant gramin bank' },
    { key: 'rrb_po', icon: '🏦', name: 'RRB PO (IBPS RRB)', desc: 'Officer Scale I, II & III Mock Test', keywords: 'ibps rrb po officer scale 1 2 3' },
    { key: 'ibps_po', icon: '🏛️', name: 'IBPS PO', desc: 'Probationary Officers Free Mock Test', keywords: 'ibps po probationary officer' },
    { key: 'ibps_clerk', icon: '📝', name: 'IBPS Clerk', desc: 'Clerical Cadre (CSA) Mock Test', keywords: 'ibps clerk csa clerical' },
    { key: 'ibps_so', icon: '👔', name: 'IBPS SO', desc: 'Specialist Officers Mock Test', keywords: 'ibps so specialist officer' },
    { key: 'sbi_po', icon: '💳', name: 'SBI PO', desc: 'State Bank Probationary Officer', keywords: 'sbi po state bank of india' },
    { key: 'sbi_clerk', icon: '📋', name: 'SBI Clerk', desc: 'Junior Associates Free Mock Test', keywords: 'sbi clerk junior associate' },
    { key: 'rbi_grade_b', icon: '🪙', name: 'RBI Grade A / B', desc: 'Reserve Bank Officer Mock Test', keywords: 'rbi grade a grade b officer' },
    { key: 'rbi_assistant', icon: '💼', name: 'RBI Assistant', desc: 'Reserve Bank Clerical Mock Test', keywords: 'rbi assistant' },
    { key: 'other_banking', icon: '🏢', name: 'Other Banking', desc: 'NABARD, SIDBI, LIC, IDBI & Punjab & Sind Bank', keywords: 'nabard sidbi lic idbi punjab sind bank sco' }
  ],
  railways: [
    { key: 'rrb_ntpc', icon: '🚆', name: 'RRB NTPC', desc: 'Graduate & Undergraduate Posts', keywords: 'rrb ntpc non technical railway' },
    { key: 'rrb_group_d', icon: '🛠️', name: 'RRB Group D', desc: 'Level-1 Track & Helper Posts', keywords: 'rrb group d level 1 railway' },
    { key: 'rrb_alp', icon: '🚄', name: 'RRB ALP', desc: 'Assistant Loco Pilot CBT', keywords: 'rrb alp assistant loco pilot railway' },
    { key: 'rrb_technician', icon: '⚙️', name: 'RRB Technician', desc: 'Technician Grade I & III', keywords: 'rrb technician tech grade railway' },
    { key: 'rrb_je', icon: '📐', name: 'RRB JE', desc: 'Junior Engineer CBT', keywords: 'rrb je junior engineer railway' },
    { key: 'rpf', icon: '🛡️', name: 'RPF Constable & SI', desc: 'Railway Protection Force', keywords: 'rpf constable si sub inspector railway' }
  ],
  upsc: [
    { key: 'upsc_gs', icon: '🏛️', name: 'UPSC CSE Prelims GS (Paper-I)', desc: 'Polity, History, Economy, Geo & Current', keywords: 'upsc cse ias ips prelims gs paper 1' },
    { key: 'upsc_csat', icon: '🧠', name: 'UPSC CSE CSAT (Paper-II)', desc: 'Comprehension, Reasoning & Numeracy', keywords: 'upsc csat paper 2 aptitude' },
    { key: 'upsc_cds', icon: '🎖️', name: 'UPSC CDS', desc: 'Combined Defence Services (IMA/INA/AFA/OTA)', keywords: 'upsc cds combined defence services' },
    { key: 'upsc_nda', icon: '🛡️', name: 'UPSC NDA', desc: 'National Defence Academy & Naval Academy', keywords: 'upsc nda national defence academy' },
    { key: 'upsc_capf', icon: '⚔️', name: 'UPSC CAPF (AC)', desc: 'Assistant Commandant (BSF, CRPF, CISF, ITBP, SSB)', keywords: 'upsc capf ac assistant commandant' },
    { key: 'upsc_epfo', icon: '📋', name: 'UPSC EPFO', desc: 'Enforcement Officer / Accounts Officer & APFC', keywords: 'upsc epfo eo ao apfc' },
    { key: 'upsc_ies', icon: '⚙️', name: 'UPSC ESE / IES', desc: 'Engineering Services Examination', keywords: 'upsc ese ies engineering services' },
    { key: 'upsc_cms', icon: '🩺', name: 'UPSC CMS', desc: 'Combined Medical Services Examination', keywords: 'upsc cms combined medical services' }
  ],
  apsc_cce: [
    { key: 'apsc_gs', icon: '🎯', name: 'APSC Prelims GS (Paper-I)', desc: 'General Studies & Assam GK', keywords: 'apsc cce acs aps gs paper 1 assam' },
    { key: 'apsc_csat', icon: '🧠', name: 'APSC Prelims CSAT (Paper-II)', desc: 'Aptitude, Reasoning & Comprehension', keywords: 'apsc csat paper 2' }
  ],
  assam_tet: [
    { key: 'tet_lp', icon: '🎒', name: 'Assam TET (Lower Primary)', desc: 'LP Paper-I (Class I to V)', keywords: 'assam tet lp lower primary paper 1' },
    { key: 'tet_up', icon: '🎓', name: 'Assam TET (Upper Primary)', desc: 'UP Paper-II (Class VI to VIII)', keywords: 'assam tet up upper primary paper 2' },
    { key: 'gt_pgt', icon: '📘', name: 'Graduate & PG Teacher (GT/PGT)', desc: 'High & Higher Secondary Teacher', keywords: 'assam graduate teacher gt pgt high school' },
    { key: 'ctet', icon: '🏫', name: 'CTET (Paper I & II)', desc: 'Central Teacher Eligibility Test', keywords: 'ctet central teacher eligibility' }
  ],
  agniveer: [
    { key: 'agniveer_army', icon: '🪖', name: 'Agniveer Army', desc: 'GD, Clerk, Technical & Tradesman', keywords: 'agniveer army gd clerk technical tradesman' },
    { key: 'agniveer_navy', icon: '⚓', name: 'Agniveer Navy (SSR / MR)', desc: 'Indian Navy Sailor Entry', keywords: 'agniveer navy ssr mr' },
    { key: 'agniveer_airforce', icon: '✈️', name: 'Agniveer Air Force (X / Y)', desc: 'Agniveer Vayu Science & Non-Science', keywords: 'agniveer air force vayu group x y' },
    { key: 'cds_nda', icon: '🎖️', name: 'NDA & CDS', desc: 'Officer Entry Defence Exam', keywords: 'nda cds defence officer' }
  ],
  _default: []
};

function hasPostSubCategories(category) {
  const items = SUB_CATEGORIES[category];
  return Array.isArray(items) && items.length > 0;
}

function extractSubjectBadgeLabel(testData) {
  const rawSubj = String(testData.section || testData.subject || '').trim();
  const hay = `${rawSubj} ${testData.testName || testData.title || ''}`.toLowerCase();
  if (/\b(reason|reasoning|puzzle|syllogism|seating)\b/i.test(hay)) return 'Reasoning';
  if (/\b(quant|quantitative|math|maths|mathematics|numerical|arithmetic|di)\b/i.test(hay)) return 'Quant';
  if (/\b(english|eng|rc|comprehension|cloze)\b/i.test(hay)) return 'English';
  if (/\b(hindi|vyakaran|muhavare)\b/i.test(hay)) return 'Hindi';
  if (/\b(general science|science|physics|chemistry|biology|ncert)\b/i.test(hay)) return 'Science';
  if (/\b(computer|ms office|dbms|cyber)\b/i.test(hay)) return 'Computer';
  if (/\b(assamese)\b/i.test(hay)) return 'Assamese';
  if (/\b(bengali)\b/i.test(hay)) return 'Bengali';
  if (/\b(bodo)\b/i.test(hay)) return 'Bodo';
  if (/\b(cdp|pedagogy|child dev)\b/i.test(hay)) return 'CDP';
  if (/\b(gk|ga|general knowledge|general awareness|general studies|current affairs|static gk|history|polity|geography|economy)\b/i.test(hay)) return 'GK';
  if (rawSubj) return rawSubj.charAt(0).toUpperCase() + rawSubj.slice(1).toLowerCase();
  return 'Subject';
}

function getTestTypeBadge(testData, fallbackSub = '') {
  const rawSub = String(testData.subCategory || fallbackSub || '').toLowerCase().trim();
  const titleHay = `${testData.testName || ''} ${testData.title || ''} ${testData.testId || ''}`.toLowerCase();

  if (rawSub === 'previous_year' || rawSub === 'pyq' || rawSub === 'pyp') {
    return { label: 'PYP', cls: 'is-type-pyp' };
  }
  if (rawSub === 'speed_boost' || rawSub === 'speed_booster') {
    return { label: 'SPEED', cls: 'is-type-speed' };
  }
  if (rawSub === 'subject_wise') {
    return { label: extractSubjectBadgeLabel(testData), cls: 'is-type-subject' };
  }
  if (rawSub === 'full_mock') {
    return { label: 'FULL', cls: 'is-type-full' };
  }

  // Fallback for post-based tests (e.g. rrb_clerk, rrb_ntpc, upsc_gs)
  if (/\b(previous\s*year|pyq|pyp|shift\s*paper|memory\s*based)\b/i.test(titleHay)) {
    return { label: 'PYP', cls: 'is-type-pyp' };
  }
  if (/\b(speed\s*boost|rapid\s*fire|speed\s*drill)\b/i.test(titleHay)) {
    return { label: 'SPEED', cls: 'is-type-speed' };
  }
  if (/\b(subject[\s_-]*wise|sectional|topic[\s_-]*wise)\b/i.test(titleHay) || (testData.section || testData.subject)) {
    return { label: extractSubjectBadgeLabel(testData), cls: 'is-type-subject' };
  }
  if (/\b(full[\s_-]*mock|full[\s_-]*length|full[\s_-]*test|mock\s*test|mock\s*\d+)\b/i.test(titleHay)) {
    return { label: 'FULL', cls: 'is-type-full' };
  }
  return null;
}

function renderSubCategoryGrid(category, filterText = '') {
  const grid = document.getElementById('sub-category-grid');
  if (!grid) return;
  grid.innerHTML = '';

  const allItems = SUB_CATEGORIES[category] || SUB_CATEGORIES._default;
  const filterWrap = document.getElementById('sub-filter-wrap');
  const subSearchInput = document.getElementById('sub-search-input');
  if (filterWrap) {
    if (allItems.length > 4) {
      filterWrap.classList.remove('hidden');
      if (subSearchInput) {
        const sampleNames = allItems.slice(0, 3).map(i => i.name.replace(/\s*\([^)]*\)/g, '').trim()).join(', ');
        subSearchInput.placeholder = `Filter ${categoryNames[category] || category} tests (e.g. ${sampleNames})...`;
      }
    } else {
      filterWrap.classList.add('hidden');
    }
  }

  const q = (filterText || '').toLowerCase().trim();
  const stopWords = new Set(['free', 'mock', 'test', 'tests', 'exam', 'exams', 'online', 'practice']);
  const tokens = q.split(/\s+/).filter(t => t && !stopWords.has(t));
  const items = tokens.length === 0
    ? allItems
    : allItems.filter(item => {
      const hay = `${item.name} ${item.desc} ${item.key} ${item.keywords || ''}`.toLowerCase();
      return tokens.every(tok => hay.includes(tok));
    });

  if (items.length === 0) {
    grid.innerHTML = `<div class="mocktest-search-empty">No matching test type found for "<strong>${filterText.replace(/</g, '&lt;')}</strong>". Try clearing the filter.</div>`;
    return;
  }

  items.forEach(item => {
    const btn = document.createElement('button');
    btn.className = 'sub-card';
    btn.innerHTML = `
          <span class="sub-icon">${item.icon}</span>
          <span class="sub-name">${item.name}</span>
          <span class="sub-desc">${item.desc}</span>
        `;
    btn.onclick = () => selectSubCategory(item.key);
    grid.appendChild(btn);
  });
}

function selectSubCategory(subCategory) {
  selectedSubCategory = subCategory;
  pushUrlState(selectedCategory, subCategory, null);
  recordRecentVisit({ exam: selectedCategory, sub: subCategory });

  if (isStudyMode) {
    startStudyMode(selectedCategory, subCategory, null, 'en');
  } else {
    loadTestsDynamically(selectedCategory, subCategory);
  }
}

// ── Dynamic Test Loader Action ───────────────────────
async function loadTestsDynamically(category, subCategory) {
  if (subScreen) subScreen.classList.add('hidden');
  if (testSelectionScreen) testSelectionScreen.classList.add('hidden');

  if (testSelectionExamBadge) {
    const catName = categoryNames[category] || category.toUpperCase();
    const isAllSub = !subCategory || subCategory === 'all';
    const subItems = SUB_CATEGORIES[category] || SUB_CATEGORIES._default;
    const matchedSub = !isAllSub ? subItems.find(item => item.key === subCategory) : null;
    const subLabel = isAllSub ? '' : (matchedSub ? matchedSub.name : subCategory.replace(/_/g, ' ').toUpperCase());
    testSelectionExamBadge.textContent = subLabel ? `${catName} - ${subLabel}` : catName;
    updatePageSeo(
      `${subLabel || catName} Free Mock Test | MockOla by NJ Hub`,
      `Take free online ${subLabel || catName} mock tests on MockOla by NJ Hub with real exam timers, negative marking, and instant solutions.`
    );
  }

  const stageTabsContainer = document.getElementById('stage-filter-tabs');
  if (stageTabsContainer) {
    stageTabsContainer.innerHTML = '';
    stageTabsContainer.classList.add('hidden');
  }

  const tabsContainer = document.getElementById('subject-filter-tabs');
  if (tabsContainer) {
    tabsContainer.innerHTML = '';
    tabsContainer.classList.add('hidden');
  }

  const listContainer = document.getElementById('dynamic-test-list');
  if (!listContainer) return;
  listContainer.innerHTML = ''; // Clear previous content

  showGlobalLoader('Loading available tests...', loadTestsDynamically, category, subCategory);

  const POST_FILTER_KEYWORDS = {
    rrb_ntpc: ['ntpc'],
    rrb_group_d: ['group d', 'group-d', 'level 1'],
    rrb_alp: ['alp', 'loco pilot'],
    rrb_technician: ['technician', 'tech'],
    rrb_je: ['je', 'junior engineer'],
    rpf: ['rpf'],
    upsc_gs: ['gs', 'general studies', 'paper 1', 'paper-1', 'paper i'],
    upsc_csat: ['csat', 'paper 2', 'paper-2', 'paper ii'],
    upsc_cds: ['cds', 'combined defence'],
    upsc_nda: ['nda', 'national defence'],
    upsc_capf: ['capf', 'commandant'],
    upsc_epfo: ['epfo', 'apfc', 'enforcement officer'],
    upsc_ies: ['ese', 'ies', 'engineering services'],
    upsc_cms: ['cms', 'medical services'],
    apsc_gs: ['gs', 'general studies', 'paper 1', 'paper-1', 'paper i'],
    apsc_csat: ['csat', 'paper 2', 'paper-2', 'paper ii'],
    tet_lp: ['lp', 'lower primary', 'paper 1', 'paper i'],
    tet_up: ['up', 'upper primary', 'paper 2', 'paper ii'],
    gt_pgt: ['gt', 'pgt', 'graduate teacher'],
    ctet: ['ctet'],
    agniveer_army: ['army', 'gd', 'clerk', 'tradesman'],
    agniveer_navy: ['navy', 'ssr', 'mr'],
    agniveer_airforce: ['air force', 'airforce', 'vayu', 'group x', 'group y'],
    cds_nda: ['nda', 'cds'],
    weekly_ca: ['current affairs', 'weekly ca', 'national', 'international'],
    assam_ne_ca: ['assam', 'northeast', 'bihu', 'cabinet'],
    history_culture: ['history', 'culture', 'ahom', 'freedom'],
    polity: ['polity', 'constitution', 'parliament'],
    geography: ['geography', 'rivers', 'national parks'],
    general_science: ['science', 'physics', 'chemistry', 'biology'],
    economy_budget: ['economy', 'budget', 'rbi', 'five-year'],
    banking_awareness: ['banking awareness', 'financial awareness', 'repo', 'npa'],
    computer: ['computer', 'ms office', 'networking', 'dbms'],
    static_gk: ['static gk', 'dams', 'airports', 'folk', 'books']
  };

  try {
    const isAllSub = !subCategory || subCategory === 'all';
    const dbSubCategory = dbSubCategoryMap[subCategory] || subCategory;
    let matchedDocs = [];
    let usingOfflineCatalog = false;

    if (nativeBridge.isNetworkOnline()) {
      try {
        const q = isAllSub
          ? query(collection(db, 'tests'), where('exam', '==', category))
          : query(
            collection(db, 'tests'),
            where('exam', '==', category),
            where('subCategory', '==', dbSubCategory)
          );
        const snapshot = await getDocs(q);
        matchedDocs = snapshot.docs;

        // If a post sub-category has no dedicated Firestore subCategory yet, filter existing tests by post keyword
        if (!isAllSub && matchedDocs.length === 0 && POST_FILTER_KEYWORDS[subCategory]) {
          const allExamSnap = await getDocs(query(collection(db, 'tests'), where('exam', '==', category)));
          const kws = POST_FILTER_KEYWORDS[subCategory];
          matchedDocs = allExamSnap.docs.filter(docSnap => {
            const d = docSnap.data();
            const hay = `${d.testName || ''} ${d.title || ''} ${d.section || ''} ${d.subCategory || ''}`.toLowerCase();
            return kws.some(kw => hay.includes(kw));
          });
        }

        if (matchedDocs.length > 0) {
          await offlineStore.cacheCatalogTests(
            category,
            isAllSub ? 'all' : subCategory,
            matchedDocs.map(d => ({ id: d.id, data: d.data() }))
          );
        }
      } catch (netErr) {
        console.warn('Online test catalog fetch failed, trying offline cache:', netErr);
        usingOfflineCatalog = true;
      }
    } else {
      usingOfflineCatalog = true;
    }

    if (usingOfflineCatalog) {
      let cached = isAllSub
        ? await offlineStore.getCachedCatalogTestsByExam(category)
        : await offlineStore.getCachedCatalogTests(category, dbSubCategory);
      if (!isAllSub && cached.length === 0 && dbSubCategory !== subCategory) {
        cached = await offlineStore.getCachedCatalogTests(category, subCategory);
      }
      if (!isAllSub && cached.length === 0 && POST_FILTER_KEYWORDS[subCategory]) {
        const allCached = await offlineStore.getCachedCatalogTestsByExam(category);
        const kws = POST_FILTER_KEYWORDS[subCategory];
        cached = allCached.filter(docSnap => {
          const d = docSnap.data();
          const hay = `${d.testName || ''} ${d.title || ''} ${d.section || ''} ${d.subCategory || ''}`.toLowerCase();
          return kws.some(kw => hay.includes(kw));
        });
      }

      // Ensure downloaded tests always show up even if catalog was never cached separately
      const downloadedAll = await offlineStore.listDownloadedTests();
      const seenTestIds = new Set(cached.map(c => c.data()?.testId).filter(Boolean));
      for (const dl of downloadedAll) {
        const matchesSub = isAllSub || dl.subCategory === dbSubCategory || dl.subCategory === subCategory;
        if (dl.exam === category && matchesSub && !seenTestIds.has(dl.testId)) {
          const hydratedMeta = offlineStore.hydrateSerializedValue(dl.testMeta || {});
          cached.push({
            id: dl.testId,
            data: () => ({
              exam: dl.exam,
              subCategory: dl.subCategory,
              testId: dl.testId,
              testName: dl.testName,
              questionCount: dl.questionCount,
              ...hydratedMeta
            })
          });
        }
      }
      matchedDocs = cached;
    }

function getCurrentIsoWeekKey() {
  // Use IST (UTC+05:30) calendar date so Sunday 06:30 AM IST drops align consistently
  const istNow = new Date(Date.now() + 330 * 60 * 1000);
  const utc = new Date(Date.UTC(istNow.getUTCFullYear(), istNow.getUTCMonth(), istNow.getUTCDate()));
  const dayNum = utc.getUTCDay() || 7;
  utc.setUTCDate(utc.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(utc.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil((((utc - yearStart) / 86400000) + 1) / 7);
  return `${utc.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

function getTestCreatedMs(data) {
  const c = data?.createdAt;
  if (!c) return 0;
  if (typeof c.toMillis === 'function') return c.toMillis();
  if (typeof c.seconds === 'number') return c.seconds * 1000;
  const parsed = Date.parse(c);
  return Number.isFinite(parsed) ? parsed : 0;
}

    if (matchedDocs.length === 0) {
      listContainer.innerHTML = `<div style="grid-column: 1 / -1; text-align: center; color: var(--text-secondary); padding: 20px;">No tests available for this selection.</div>`;
    } else {
      const currentWeekKey = getCurrentIsoWeekKey();
      const extractNum = (str) => {
        const match = String(str || '').match(/(\d+)/);
        return match ? parseInt(match[1], 10) : 0;
      };
      const sortedDocs = [...matchedDocs].sort((a, b) => {
        const aData = a.data();
        const bData = b.data();
        const aWeek = String(aData.weekKey || '');
        const bWeek = String(bData.weekKey || '');
        if (aWeek !== bWeek) return bWeek.localeCompare(aWeek);
        const timeDiff = getTestCreatedMs(bData) - getTestCreatedMs(aData);
        if (timeDiff !== 0) return timeDiff;
        const aNum = extractNum(aData.testId) || extractNum(aData.testName);
        const bNum = extractNum(bData.testId) || extractNum(bData.testName);
        return bNum - aNum;
      });

      // Extract type tabs (Full Test / PYP / Speed) & unique subject tabs
      const getDocSubjectTab = (data, badge) => {
        if (badge && (badge.cls === 'is-type-full' || badge.cls === 'is-type-pyp' || badge.cls === 'is-type-speed')) {
          return '';
        }
        if (badge && badge.cls === 'is-type-subject') {
          return badge.label;
        }
        const rawSubj = String(data.section || data.subject || '').trim();
        if (rawSubj) return extractSubjectBadgeLabel(data);
        const nameLower = String(data.testName || '').toLowerCase();
        if (nameLower.includes('hindi')) return 'Hindi';
        if (nameLower.includes('reasoning')) return 'Reasoning';
        if (nameLower.includes('math') || nameLower.includes('quant')) return 'Quant';
        if (nameLower.includes('english')) return 'English';
        if (nameLower.includes('science')) return 'Science';
        if (nameLower.includes('computer')) return 'Computer';
        if (nameLower.includes('gk') || nameLower.includes('general knowledge')) return 'GK';
        return '';
      };

      let hasFullTests = false;
      let hasPypTests = false;
      let hasSpeedTests = false;
      const subjects = new Set();
      sortedDocs.forEach(doc => {
        const data = doc.data();
        const badge = getTestTypeBadge(data, subCategory);
        if (badge && badge.cls === 'is-type-full') hasFullTests = true;
        else if (badge && badge.cls === 'is-type-pyp') hasPypTests = true;
        else if (badge && badge.cls === 'is-type-speed') hasSpeedTests = true;
        else {
          const subj = getDocSubjectTab(data, badge);
          if (subj) subjects.add(subj);
        }
      });

      const subjectsArray = Array.from(subjects).sort();
      const filterTabLabels = ['All Tests'];
      if (hasFullTests) filterTabLabels.push('Full Test');
      if (hasPypTests) filterTabLabels.push('PYP');
      if (hasSpeedTests) filterTabLabels.push('Speed');
      filterTabLabels.push(...subjectsArray);

      const stageMeta = getExamStageMetadata(category, subCategory);
      const hasAnyStage2 = sortedDocs.some(d => detectTestStage(d.data(), category, subCategory) === 'stage2');
      const showStageTabs = stageMeta.isTwoStage || hasAnyStage2;
      let activeStageFilter = 'all';
      let activeSubjectFilter = 'All Tests';

      const downloadedMap = new Map();
      const downloadedItems = await offlineStore.listDownloadedTests();
      downloadedItems.forEach((item) => {
        downloadedMap.set(offlineStore.buildTestKey(item.exam, item.subCategory, item.testId), item);
      });

      const downloadToolbar = document.getElementById('test-download-toolbar');
      const downloadSummary = document.getElementById('test-download-summary');
      const downloadAllBtn = document.getElementById('download-all-tests-btn');

      const updateToolbarSummary = (currentDocs) => {
        if (!downloadToolbar) return;
        if (!currentDocs || currentDocs.length === 0) {
          downloadToolbar.classList.add('hidden');
          return;
        }
        downloadToolbar.classList.remove('hidden');
        const savedHere = currentDocs.filter(d => {
          const td = d.data();
          const aSub = td.subCategory || subCategory;
          return downloadedMap.has(offlineStore.buildTestKey(category, aSub, td.testId));
        }).length;
        if (downloadSummary) {
          downloadSummary.textContent = `${savedHere}/${currentDocs.length} saved for offline practice`;
        }
        if (downloadAllBtn) {
          const allSaved = savedHere === currentDocs.length;
          downloadAllBtn.disabled = false;
          downloadAllBtn.textContent = allSaved ? '✓ All Saved Offline' : '⬇ Save All Offline';
          downloadAllBtn.onclick = async () => {
            if (allSaved) {
              showToast('All tests in this list are already saved offline.', 'info');
              return;
            }
            if (!nativeBridge.isNetworkOnline()) {
              showToast('Connect to the internet to download new tests.', 'warning');
              return;
            }
            downloadAllBtn.disabled = true;
            let done = 0;
            const toDownload = currentDocs.filter(d => {
              const td = d.data();
              const aSub = td.subCategory || subCategory;
              return !downloadedMap.has(offlineStore.buildTestKey(category, aSub, td.testId));
            });
            for (const d of toDownload) {
              const td = d.data();
              const aSub = td.subCategory || subCategory;
              downloadAllBtn.textContent = `Saving ${++done}/${toDownload.length}...`;
              const saved = await downloadTestForOffline(category, aSub, td.testId, td, true);
              if (saved) {
                downloadedMap.set(offlineStore.buildTestKey(category, aSub, td.testId), saved);
              }
            }
            renderTestCards();
            showToast(`Saved ${done} test(s) for offline practice.`, 'success');
          };
        }
      };

      const renderTestCards = () => {
        listContainer.innerHTML = '';

        let filteredDocs = sortedDocs;
        if (showStageTabs && activeStageFilter !== 'all') {
          filteredDocs = filteredDocs.filter(doc => detectTestStage(doc.data(), category, subCategory) === activeStageFilter);
        }
        if (activeSubjectFilter && activeSubjectFilter !== 'All Tests') {
          filteredDocs = filteredDocs.filter(doc => {
            const data = doc.data();
            const badge = getTestTypeBadge(data, subCategory);
            if (activeSubjectFilter === 'Full Test') return badge && badge.cls === 'is-type-full';
            if (activeSubjectFilter === 'PYP') return badge && badge.cls === 'is-type-pyp';
            if (activeSubjectFilter === 'Speed') return badge && badge.cls === 'is-type-speed';
            return getDocSubjectTab(data, badge) === activeSubjectFilter;
          });
        }

        updateToolbarSummary(filteredDocs);

        if (filteredDocs.length === 0) {
          const emptyMsg = (showStageTabs && activeStageFilter === 'stage2')
            ? `No ${stageMeta.stage2Label} tests added yet. Try ${stageMeta.stage1Label} or All Tests.`
            : (usingOfflineCatalog ? 'No cached or downloaded tests found offline for this category.' : 'No tests available for this section.');
          listContainer.innerHTML = `<div style="grid-column: 1 / -1; text-align: center; color: var(--text-secondary); padding: 20px;">${emptyMsg}</div>`;
          return;
        }

        filteredDocs.forEach(doc => {
          const testData = doc.data();
          const actualSub = testData.subCategory || subCategory;
          const offlineKey = offlineStore.buildTestKey(category, actualSub, testData.testId);
          const savedRecord = downloadedMap.get(offlineKey);
          const isSavedOffline = Boolean(savedRecord);

          const cardWrap = document.createElement('div');
          cardWrap.className = 'test-card-item';

          const btn = document.createElement('button');
          btn.className = 'sub-card';
          const testStage = showStageTabs ? detectTestStage(testData, category, actualSub) : '';
          const stageLabel = testStage === 'stage2' ? stageMeta.stage2Label : (testStage === 'stage1' ? stageMeta.stage1Label : '');
          const isNewWeek = Boolean(testData.weekKey && testData.weekKey === currentWeekKey);
          const stageBadgeHtml = stageLabel
            ? `<span class="test-stage-pill ${testStage === 'stage2' ? 'is-stage2' : 'is-stage1'}">${stageLabel}</span>`
            : '';
          const weekBadgeHtml = isNewWeek
            ? `<span class="new-week-pill">NEW THIS WEEK</span>`
            : '';
          const typeBadge = getTestTypeBadge(testData, subCategory);
          const typeBadgeHtml = typeBadge
            ? `<span class="test-type-pill ${typeBadge.cls}">${typeBadge.label}</span>`
            : '';
          const leftBadgesHtml = (weekBadgeHtml || stageBadgeHtml)
            ? `<div class="test-badges-left">${weekBadgeHtml}${stageBadgeHtml}</div>`
            : '<div class="test-badges-left"></div>';
          const badgesWrapHtml = (stageBadgeHtml || weekBadgeHtml || typeBadgeHtml)
            ? `<div class="test-card-badges">${leftBadgesHtml}${typeBadgeHtml}</div>`
            : '';
          const metaSubtext = testData.weekRangeLabel
            ? `${testData.weekRangeLabel} • ${testData.questionCount || 15} Qs`
            : (isStudyMode ? 'Study questions & answers' : 'Start practice mock test');
          btn.innerHTML = `
                <span class="sub-icon">${isStudyMode ? '📖' : '📝'}</span>
                <span class="sub-name">${testData.testName || 'Practice Test'}</span>
                <span class="sub-desc">${metaSubtext}</span>
                ${badgesWrapHtml}
              `;
          btn.onclick = () => {
            let testLang = 'en';
            const testNameLower = (testData.testName || '').toLowerCase();
            const subjectLower = (testData.section || testData.subject || '').toLowerCase();
            if (testNameLower.includes('hindi') || subjectLower.includes('hindi')) {
              testLang = 'hi';
            } else if (testNameLower.includes('assamese') || subjectLower.includes('assamese')) {
              testLang = 'as';
            } else if (testNameLower.includes('bengali') || subjectLower.includes('bengali')) {
              testLang = 'bn';
            } else if ((testNameLower.includes('bodo') || subjectLower.includes('bodo')) && isLanguageAllowedForCategory('brx', category)) {
              testLang = 'brx';
            }

            // ── Study Mode Branch ──
            if (isStudyMode) {
              startStudyMode(category, actualSub, testData.testId, testLang);
              return;
            }

            // ── Mock Test Mode (CBT Instructions -> Official Structure Workstation) ──
            removeExamStorageItem('current_answers');
            removeExamStorageItem('is_reattempting');
            clearActiveExamSession();
            selectedTestTitle = testData.testName || '';
            selectedTestMeta = testData;
            const structCfg = getExamStructureConfig(category, actualSub, testData);
            timingMode = structCfg.timingMode;
            fetchQuestions(category, actualSub, testData.testId, testLang, { testName: testData.testName, testMeta: testData, keepTimingMode: true, forceFreshStart: true });
          };

          const offlineBar = document.createElement('div');
          offlineBar.className = 'test-offline-bar';
          const metaLabel = document.createElement('span');
          metaLabel.className = 'test-offline-meta';
          metaLabel.textContent = isSavedOffline
            ? `✓ Ready offline (${savedRecord.questionCount || testData.questionCount || '?'} Qs)`
            : (!nativeBridge.isNetworkOnline() ? 'Not downloaded' : 'Online only');

          const dlBtn = document.createElement('button');
          dlBtn.type = 'button';
          dlBtn.className = `test-offline-btn ${isSavedOffline ? 'is-saved' : ''}`;
          dlBtn.textContent = isSavedOffline ? '✓ Saved · Remove' : '⬇ Save Offline';
          dlBtn.onclick = async (e) => {
            e.stopPropagation();
            if (isSavedOffline) {
              await offlineStore.deleteDownloadedTest(category, actualSub, testData.testId);
              downloadedMap.delete(offlineKey);
              await refreshOfflineStatusBanner();
              renderTestCards();
              showToast('Removed from offline storage.', 'info');
              return;
            }
            if (!nativeBridge.isNetworkOnline()) {
              showToast('Connect to the internet to save this test offline.', 'warning');
              return;
            }
            dlBtn.disabled = true;
            dlBtn.textContent = 'Saving...';
            const saved = await downloadTestForOffline(category, actualSub, testData.testId, testData, false);
            if (saved) {
              downloadedMap.set(offlineKey, saved);
            }
            renderTestCards();
          };

          offlineBar.appendChild(metaLabel);
          offlineBar.appendChild(dlBtn);
          cardWrap.appendChild(btn);
          cardWrap.appendChild(offlineBar);
          listContainer.appendChild(cardWrap);
        });
      };

      // Render Two-Part Exam Stage Tabs (Prelims / Mains, Tier-I / Tier-II, CBT-1 / CBT-2)
      if (stageTabsContainer && showStageTabs) {
        const s1Count = sortedDocs.filter(d => detectTestStage(d.data(), category, subCategory) === 'stage1').length;
        const s2Count = sortedDocs.filter(d => detectTestStage(d.data(), category, subCategory) === 'stage2').length;
        stageTabsContainer.classList.remove('hidden');

        [
          { key: 'all', label: `All Tests (${sortedDocs.length})` },
          { key: 'stage1', label: `${stageMeta.stage1Label} (${s1Count})` },
          { key: 'stage2', label: `${stageMeta.stage2Label} (${s2Count})` }
        ].forEach((tab, idx) => {
          const tabBtn = document.createElement('button');
          tabBtn.className = 'filter-tab';
          if (idx === 0) tabBtn.classList.add('active');
          tabBtn.textContent = tab.label;
          tabBtn.onclick = () => {
            stageTabsContainer.querySelectorAll('.filter-tab').forEach(b => b.classList.remove('active'));
            tabBtn.classList.add('active');
            activeStageFilter = tab.key;
            renderTestCards();
          };
          stageTabsContainer.appendChild(tabBtn);
        });
      }

      // Render Type & Subject Filter Tabs
      if (tabsContainer && filterTabLabels.length > 1) {
        tabsContainer.classList.remove('hidden');

        filterTabLabels.forEach((tabLabel, idx) => {
          const tabBtn = document.createElement('button');
          tabBtn.className = 'filter-tab';
          if (idx === 0) tabBtn.classList.add('active');
          tabBtn.textContent = tabLabel;
          tabBtn.onclick = () => {
            tabsContainer.querySelectorAll('.filter-tab').forEach(b => b.classList.remove('active'));
            tabBtn.classList.add('active');
            activeSubjectFilter = tabLabel;
            renderTestCards();
          };
          tabsContainer.appendChild(tabBtn);
        });
      }

      // Initial Render
      renderTestCards();
    }

    hideGlobalLoader();
    if (testSelectionScreen) testSelectionScreen.classList.remove('hidden');
  } catch (error) {
    console.error('Error loading tests:', error);
    showGlobalError('Failed to load tests. Please check your connection.');
  }
}

// ── Test Selection Back Button Action ─────────────────
function goBackToSubCategories() {
  if (!hasPostSubCategories(selectedCategory)) {
    goBackToCategories();
    return;
  }
  pushUrlState(selectedCategory, null, null);
  initFromURL(true);
}

// ── Result Screen Back Button Action ──────────────────
function goBackToTestSelection() {
  if (timerBadge) timerBadge.classList.remove('danger');
  customOverallDurationSeconds = null;
  resetResultDetailAnalyzeState();
  if (resultScreen) resultScreen.classList.add('hidden');
  closeResultPalette();

  const statusContainer = document.getElementById('save-status-container');
  if (statusContainer) statusContainer.innerHTML = '';

  const targetSub = hasPostSubCategories(selectedCategory) ? selectedSubCategory : null;
  pushUrlState(selectedCategory, targetSub, null);
  initFromURL(true);
}

// ── Restart (go back to start screen) ────────────────
function restartQuiz() {
  if (timerInterval) {
    clearInterval(timerInterval);
    timerInterval = null;
  }
  if (timerBadge) timerBadge.classList.remove('danger');
  resultScreen.classList.add('hidden');
  closeResultPalette();
  closeCategoryGroup();

  const statusContainer = document.getElementById('save-status-container');
  if (statusContainer) statusContainer.innerHTML = '';
  pushUrlState(null, null, null);
  initFromURL(true);
}

// ── Reattempt Test (same test, reset all state & show Instructions) ──────
function reattemptTest() {
  if (!ensureCbtDomMounted()) {
    ensureAuthenticatedForTest(() => reattemptTest(), 'Sign in with Google or your NJ Hub account to reattempt this mock test.');
    return;
  }
  // Clear any running timer
  if (timerInterval) {
    clearInterval(timerInterval);
    timerInterval = null;
  }
  if (timerBadge) timerBadge.classList.remove('danger');

  // Clear saved answers & active quiz session
  removeExamStorageItem('current_answers');
  clearActiveExamSession();
  setExamStorageItem('is_reattempting', 'true');

  // Reset scoring & timing mode for fresh attempt
  score = 0;
  correctCount = 0;
  wrongCount = 0;
  currentIndex = 0;
  activeSectionIndex = 0;
  selectedOption = -1;
  answered = false;
  const structCfg = getExamStructureConfig(selectedCategory, selectedSubCategory, selectedTestMeta);
  timingMode = structCfg.timingMode;
  customOverallDurationSeconds = null;
  sectionTimeLeft = TIME_PER_SECTION;

  // Re-initialize quiz state (clears all saved answers + time tracking)
  initializeQuizState();
  questionStartTime = 0;

  // Reset completed sections & re-open Instructions screen
  completedSections = new Set();

  // Clear save status and section breakdown from previous attempt
  const statusContainer = document.getElementById('save-status-container');
  if (statusContainer) statusContainer.innerHTML = '';
  const sectionBreakdownEl = document.getElementById('section-breakdown');
  if (sectionBreakdownEl) sectionBreakdownEl.innerHTML = '';

  // Switch to Instructions screen
  closeResultPalette();
  resetResultDetailAnalyzeState();
  resultScreen.classList.add('hidden');
  showInstructionsScreen();
}

// ── Previous Button Action ───────────────────────────
function handlePrevClick() {
  if (currentIndex > 0) {
    currentIndex--;
    loadQuestion();
    renderPalette();
  } else if (activeSectionIndex > 0) {
    const curSecKey = SECTION_ORDER[activeSectionIndex];
    const prevSecKey = SECTION_ORDER[activeSectionIndex - 1];
    const sameSession = timingMode === 'session' && (getSessionIndexForSection(curSecKey) === getSessionIndexForSection(prevSecKey));
    if (timingMode === 'overall' || sameSession) {
      activeSectionIndex--;
      const targetSectionQuestions = allQuestionsBySection[SECTION_ORDER[activeSectionIndex]];
      currentIndex = targetSectionQuestions.length > 0 ? targetSectionQuestions.length - 1 : 0;
      startSectionQuiz();
    }
  }
}

// ── Exit Test Back Action ────────────────────────────
function confirmExitQuiz() {
  showCustomConfirm("Are you sure you want to exit the test? Your progress will be lost.", () => {
    removeExamStorageItem('current_answers');
    removeExamStorageItem('is_reattempting');
    clearActiveExamSession();
    if (timerInterval) {
      clearInterval(timerInterval);
      timerInterval = null;
    }
    exitCbtWorkstationMode();
    pushUrlState(selectedCategory, selectedSubCategory, null);
    initFromURL(true);

    activeSectionIndex = 0;
    currentIndex = 0;
    completedSections = new Set();
  });
}

// ── Toggle Explanation Visibility ─────────────────────
function toggleExplanation(id, btn) {
  const el = document.getElementById(id);
  if (!el) return;
  const isOpen = el.classList.toggle('open');
  btn.classList.toggle('open', isOpen);
  // Update button label text (keep the SVG icon intact)
  const svgIcon = btn.querySelector('svg').outerHTML;
  btn.innerHTML = isOpen
    ? `${svgIcon} Hide Explanation`
    : `${svgIcon} View Explanation`;
}

// ── Clear Response ───────────────────────────────────
function clearResponse() {
  const currentSectionKey = SECTION_ORDER[activeSectionIndex];
  const state = quizState[currentSectionKey][currentIndex];

  if (state.status === 'answered') {
    quizState[currentSectionKey][currentIndex] = {
      ...state,
      status: 'skipped',
      selectedIdx: -1,
      isCorrect: null
    };

    setExamStorageItem('current_answers', JSON.stringify(quizState));

    answered = false;
    selectedOption = -1;

    const allBtns = optionsList.querySelectorAll('.option-btn');
    allBtns.forEach(b => b.classList.remove('selected'));

    syncClearButtonState();

    renderPalette();
    updateNextButtonText();
  }
}

// ── Live Language Toggle ──────────────────────────────
// Only changes the display language for the current quiz session.
function toggleLanguage(lang) {
  const syncLanguageSelects = () => {
    ['live-lang-toggle', 'result-lang-toggle'].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.value = selectedMockTestLanguage;
    });
  };

  // Prevent switching to languages disallowed for the active exam
  if (!isLanguageAllowedForCategory(lang, selectedCategory)) {
    syncLanguageSelects();
    return;
  }

  selectedMockTestLanguage = lang;
  syncLanguageSelects();

  // Re-render based on which screen is active
  if (!quizScreen.classList.contains('hidden')) {
    loadQuestion();
  } else if (!resultScreen.classList.contains('hidden')) {
    if (selectedMockTestLanguage === 'en_hi') selectedMockTestLanguage = 'en';
    renderSolutionsReview();
  }
}

// ══════════════════════════════════════════════════════
//  STUDY MODE FUNCTIONS
// ══════════════════════════════════════════════════════

// ── Mode Toggle Handler ──────────────────────────────
function setMode(mode) {
  isStudyMode = (mode === 'study');

  const mocktestBtn = document.getElementById('mode-mocktest');
  const studyBtn = document.getElementById('mode-study');
  const slider = document.getElementById('mode-toggle-slider');
  const modeDesc = document.getElementById('mode-desc');
  const quizDesc = document.querySelector('#start-screen > .quiz-desc');

  if (isStudyMode) {
    if (mocktestBtn) mocktestBtn.classList.remove('active');
    if (studyBtn) studyBtn.classList.add('active');
    if (slider) slider.classList.add('study-active');
    if (modeDesc) modeDesc.textContent = 'Read questions & answers at your own pace';
    if (quizDesc) quizDesc.textContent = 'Browse through questions and reveal answers when you\'re ready. No timer, no scoring — just learning!';
  } else {
    if (mocktestBtn) mocktestBtn.classList.add('active');
    if (studyBtn) studyBtn.classList.remove('active');
    if (slider) slider.classList.remove('study-active');
    if (modeDesc) modeDesc.textContent = 'Timed test with scoring & negative marking';
    if (quizDesc) quizDesc.textContent = 'Real Exam Pattern. Instant All-India & Assam Rank. Free CBT mock tests for ADRE, Assam Police, SSC, RRB, UPSC & Banking.';
  }

  // Toggle test count pill visibility
  document.querySelectorAll('.test-count-pill').forEach(pill => {
    pill.style.display = isStudyMode ? 'none' : '';
  });
}

// ── Start Study Mode ─────────────────────────────────
async function startStudyMode(category, subCategory, testId, testLang = 'en') {
  pushUrlState(category, subCategory, testId, 'study');
  selectedCategory = category;
  selectedSubCategory = subCategory;
  selectedTestId = testId || '';
  selectedMockTestLanguage = testLang;
  recordRecentVisit({ exam: category, sub: subCategory });

  showGlobalLoader('Loading study material...', startStudyMode, category, subCategory, testId, testLang);

  try {
    // Dynamically update SECTION_ORDER before rendering
    if (category === 'weekly_quiz') {
      SECTION_ORDER = [normalizeQuestionSection(subCategory || 'gk')];
    } else if (category === 'assam_police') {
      SECTION_ORDER = ['reasoning', 'gk', 'quant', 'english', 'general', 'assamese', 'bengali', 'bodo'];
    } else if (category === 'banking') {
      SECTION_ORDER = ['reasoning', 'quant', 'gk', 'english', 'hindi', 'computer'];
    } else if (testLang === 'hi') {
      SECTION_ORDER = ['reasoning', 'gk', 'quant', 'hindi', 'computer'];
    } else {
      SECTION_ORDER = ['reasoning', 'gk', 'quant', 'english', 'computer'];
    }

    const dbSubCategory = dbSubCategoryMap[subCategory] || subCategory;
    let questionDocs = [];

    if (!nativeBridge.isNetworkOnline()) {
      if (testId) {
        const offlineRecord = await offlineStore.getDownloadedTest(category, subCategory, testId);
        if (offlineRecord && Array.isArray(offlineRecord.questions) && offlineRecord.questions.length > 0) {
          questionDocs = offlineRecord.questions.map((item) => ({
            id: item.id,
            data: () => offlineStore.applyCachedMediaToQuestionData(
              offlineStore.hydrateSerializedValue(item.data),
              offlineRecord.mediaCache,
              resolveMediaUrl
            )
          }));
        }
      } else {
        const allDl = await offlineStore.listDownloadedTests();
        const matchingPacks = allDl.filter(p => p.exam === category && (p.subCategory === dbSubCategory || p.subCategory === subCategory));
        matchingPacks.forEach(pack => {
          (pack.questions || []).forEach(item => {
            questionDocs.push({
              id: item.id,
              data: () => offlineStore.applyCachedMediaToQuestionData(
                offlineStore.hydrateSerializedValue(item.data),
                pack.mediaCache,
                resolveMediaUrl
              )
            });
          });
        });
      }
      if (questionDocs.length === 0) {
        hideGlobalLoader();
        if (testSelectionScreen) testSelectionScreen.classList.remove('hidden');
        showToast('Study material not saved offline yet. Save the test offline while connected.', 'warning');
        return;
      }
    } else {
      const queryArgs = (subCategory && subCategory !== 'all')
        ? [
          collection(db, 'questions'),
          where('exam', '==', category),
          where('subCategory', '==', dbSubCategory)
        ]
        : [
          collection(db, 'questions'),
          where('exam', '==', category)
        ];
      if (testId) {
        queryArgs.push(where('testId', '==', testId));
      }
      const q = query(...queryArgs);
      try {
        const snapshot = await getDocs(q);
        questionDocs = snapshot.docs;
      } catch (netErr) {
        if (testId) {
          const offlineRecord = await offlineStore.getDownloadedTest(category, subCategory, testId);
          if (offlineRecord && Array.isArray(offlineRecord.questions) && offlineRecord.questions.length > 0) {
            questionDocs = offlineRecord.questions.map((item) => ({
              id: item.id,
              data: () => offlineStore.applyCachedMediaToQuestionData(
                offlineStore.hydrateSerializedValue(item.data),
                offlineRecord.mediaCache,
                resolveMediaUrl
              )
            }));
          } else {
            throw netErr;
          }
        } else {
          throw netErr;
        }
      }
    }

    if (questionDocs.length === 0) {
      hideGlobalLoader();
      if (testSelectionScreen) testSelectionScreen.classList.remove('hidden');
      showToast(`No questions available for study.`, 'warning');
      return;
    }

    // Organize questions by section (reuses same logic as fetchQuestions)
    allQuestionsBySection = {};
    SECTION_ORDER.forEach(sec => {
      allQuestionsBySection[sec] = [];
    });

    questionDocs.forEach(docSnap => {
      const data = docSnap.data();
      const rawSec = category === 'weekly_quiz'
        ? normalizeQuestionSection(subCategory || 'gk')
        : normalizeQuestionSection(data.section || 'reasoning');

      const questionObj = buildQuestionObj(docSnap, rawSec);

      if (allQuestionsBySection[questionObj.section]) {
        allQuestionsBySection[questionObj.section].push(questionObj);
      }
    });

    // Filter and sort (same logic as fetchQuestions)
    SECTION_ORDER.forEach(sec => {
      allQuestionsBySection[sec] = allQuestionsBySection[sec].filter(q => {
        let applyLang = selectedMockTestLanguage;
        if (q.section === 'hindi') applyLang = 'hi';
        if (q.section === 'english') applyLang = 'en';
        const questionLangText = typeof q.question === 'object'
          ? (q.question[applyLang] || q.question['en'] || q.question['hi'] || q.question['as'] || q.question['bn'] || q.question['brx'] || '')
          : (q.question || '');
        const hasText = questionLangText && questionLangText.trim().length > 0;
        const hasImage = q.imageUrl && q.imageUrl.trim().length > 0;
        return hasText || hasImage;
      });

      allQuestionsBySection[sec].sort((a, b) => {
        return a.id.localeCompare(b.id, undefined, { numeric: true, sensitivity: 'base' });
      });
    });

    const totalFetched = Object.values(allQuestionsBySection).reduce((a, b) => a + b.length, 0);
    if (totalFetched === 0) {
      hideGlobalLoader();
      if (testSelectionScreen) testSelectionScreen.classList.remove('hidden');
      showToast('No questions available for study.', 'warning');
      return;
    }

    // Remove empty sections to hide unnecessary tabs
    SECTION_ORDER = SECTION_ORDER.filter(sec => allQuestionsBySection[sec] && allQuestionsBySection[sec].length > 0);

    // Show study mode screen
    if (subScreen) subScreen.classList.add('hidden');
    if (testSelectionScreen) testSelectionScreen.classList.add('hidden');
    hideGlobalLoader();

    // Update study screen header
    const studyExamBadge = document.getElementById('study-exam-badge');
    if (studyExamBadge) {
      const catName = categoryNames[category] || category.toUpperCase();
      const subName = subCategory.replace('_', ' ').toUpperCase();
      studyExamBadge.textContent = `${catName} - ${subName}`;
    }

    // Update study language toggle
    syncLanguageDropdownsForCategory(category, ['study-lang-toggle']);
    const studyLangToggle = document.getElementById('study-lang-toggle');
    if (studyLangToggle) {
      if (!isLanguageAllowedForCategory(selectedMockTestLanguage, category)) {
        selectedMockTestLanguage = 'en';
      }
      studyLangToggle.value = selectedMockTestLanguage;
    }

    // Update progress text
    const progressTextEl = document.getElementById('study-progress-text');
    if (progressTextEl) {
      progressTextEl.textContent = `${totalFetched} Questions`;
    }

    // Reset reveal all state
    studyAllRevealed = false;
    const revealAllBtn = document.getElementById('study-reveal-all-btn');
    if (revealAllBtn) {
      revealAllBtn.textContent = '\ud83d\udc41 Reveal All Answers';
      revealAllBtn.classList.remove('all-revealed');
    }

    const studyScreen = document.getElementById('study-mode-screen');
    if (studyScreen) studyScreen.classList.remove('hidden');

    activeStudySectionIndex = 0;
    renderStudySectionTabs();
    renderStudyQuestions();
    window.scrollTo({ top: 0, behavior: 'smooth' });

  } catch (error) {
    console.error('Error loading study questions:', error);
    showGlobalError('Error loading questions. Please check your connection.');
  }
}

// ── Render Study Section Tabs ─────────────────────────
function renderStudySectionTabs() {
  const container = document.getElementById('study-section-tabs-container');
  if (!container) return;
  container.innerHTML = '';

  if (SECTION_ORDER.length <= 1) {
    container.classList.add('hidden');
    return;
  }
  container.classList.remove('hidden');

  SECTION_ORDER.forEach((secKey, index) => {
    const btn = document.createElement('button');
    btn.className = 'section-tab-btn';
    if (index === activeStudySectionIndex) {
      btn.classList.add('active');
    }
    btn.textContent = SECTION_NAMES[secKey] || secKey;
    btn.onclick = () => {
      activeStudySectionIndex = index;
      studyAllRevealed = false;
      const revealAllBtn = document.getElementById('study-reveal-all-btn');
      if (revealAllBtn) {
        revealAllBtn.textContent = '👁 Reveal All Answers';
        revealAllBtn.classList.remove('all-revealed');
      }
      renderStudySectionTabs();
      renderStudyQuestions();
    };
    container.appendChild(btn);
  });
}

// ── Render Study Questions ────────────────────────────
function renderStudyQuestions() {
  const container = document.getElementById('study-questions-container');
  if (!container) return;
  container.innerHTML = '';

  const optionLabels = OPTION_LABELS;
  const optionKeys = OPTION_KEYS;
  let globalNum = 1;

  const secKey = SECTION_ORDER[activeStudySectionIndex];
  const questionsArr = allQuestionsBySection[secKey] || [];

  const progressTextEl = document.getElementById('study-progress-text');
  if (progressTextEl) {
    progressTextEl.textContent = `${questionsArr.length} Questions`;
  }

  if (questionsArr.length === 0) {
    container.innerHTML = '<div style="text-align:center; padding:20px; color:var(--text-secondary);">No questions available in this section.</div>';
    return;
  }

  questionsArr.forEach((q, idx) => {
    const card = document.createElement('div');
    card.className = 'study-question-card';
    card.id = `study-card-${secKey}-${idx}`;
    card.style.animationDelay = `${Math.min(globalNum * 0.03, 0.6)}s`;

    let applyLang = selectedMockTestLanguage;
    if (q.section === 'hindi') applyLang = 'hi';
    if (q.section === 'english') applyLang = 'en';

    // Question text with fallback
    const questionLangText = typeof q.question === 'object'
      ? (q.question[applyLang] || q.question['en'] || q.question['hi'] || q.question['as'] || q.question['bn'] || q.question['brx'] || '')
      : (q.question || '');

    // Section badge
    const sectionName = SECTION_NAMES[secKey] || secKey;

    // Build options HTML
    const correctKey = (q.answer || '').toLowerCase();
    const correctIdx = optionKeys.indexOf(correctKey);

    let optionsHtml = '';
    q.options.forEach((opt, optIdx) => {
      const optImgUrl = (q.optionImages && q.optionImages[optIdx]) ? q.optionImages[optIdx].trim() : '';
      const isCorrect = optIdx === correctIdx;

      if (optImgUrl) {
        optionsHtml += `
                <div class="study-option study-option-image ${isCorrect ? 'is-correct' : ''}" onclick="selectStudyOption(this, '${secKey}', ${idx})">
                  <span class="study-key">${optionLabels[optIdx]}</span>
                  <img src="${optImgUrl}" loading="lazy" decoding="async" alt="Option ${optionLabels[optIdx]}" />
                </div>
              `;
      } else {
        let optApplyLang = selectedMockTestLanguage;
        if (q.section === 'hindi') optApplyLang = 'hi';
        if (q.section === 'english') optApplyLang = 'en';
        const optionLangText = typeof opt === 'object'
          ? (opt[optApplyLang] || opt['en'] || opt['hi'] || opt['as'] || opt['bn'] || opt['brx'] || '')
          : (opt || '');

        optionsHtml += `
                <div class="study-option ${isCorrect ? 'is-correct' : ''}" onclick="selectStudyOption(this, '${secKey}', ${idx})">
                  <span class="study-key">${optionLabels[optIdx]}</span>
                  <span>${formatMathText(optionLangText)}</span>
                </div>
              `;
      }
    });

    // Correct answer text for the answer section
    const correctOptObj = q.options[correctIdx];
    let correctOptText = '';
    if (correctOptObj) {
      const correctImgUrl = (q.optionImages && q.optionImages[correctIdx]) ? q.optionImages[correctIdx].trim() : '';
      if (correctImgUrl) {
        correctOptText = `<img src="${correctImgUrl}" loading="lazy" style="max-width:100%;border-radius:8px;" alt="Correct answer" />`;
      } else {
        let cLang = selectedMockTestLanguage;
        if (q.section === 'hindi') cLang = 'hi';
        if (q.section === 'english') cLang = 'en';
        const rawCorrectOptText = typeof correctOptObj === 'object'
          ? (correctOptObj[cLang] || correctOptObj['en'] || correctOptObj['hi'] || '')
          : (correctOptObj || '');
        correctOptText = formatMathText(rawCorrectOptText);
      }
    }

    // Explanation
    const explanationInfo = getExplanationContent(q, applyLang);
    const explanationHtml = explanationInfo.hasContent
      ? `<div class="study-explanation"><strong>Explanation</strong>${explanationInfo.html}</div>`
      : '';

    // Image
    const imageHtml = (q.imageUrl && q.imageUrl.trim())
      ? `<img class="study-question-image visible" src="${q.imageUrl}" loading="lazy" decoding="async" alt="Question illustration" />`
      : '';

    const answerId = `study-answer-${secKey}-${idx}`;

    card.innerHTML = `
            <div class="study-question-number">
              Question ${globalNum}
              <span class="study-question-section-badge">${sectionName}</span>
            </div>
            <div class="study-question-text">Q${globalNum}. ${formatMathText(questionLangText)}</div>
            ${imageHtml}
            <div class="study-options-list">
              ${optionsHtml}
            </div>
            <button type="button" class="study-show-answer-btn" id="study-btn-${secKey}-${idx}" onclick="toggleStudyAnswer('${secKey}', ${idx})">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" class="btn-icon" width="18" height="18"><polyline points="6 9 12 15 18 9"></polyline></svg>
              Show Answer
            </button>
            <div class="study-answer-section" id="${answerId}">
              <div class="study-answer-content">
                <div class="study-correct-label">\u2713 Correct Answer</div>
                <div class="study-correct-answer">
                  <span class="study-key">${correctIdx >= 0 ? optionLabels[correctIdx] : '?'}</span>
                  <span>${correctOptText}</span>
                </div>
                ${explanationHtml}
              </div>
            </div>
          `;

    container.appendChild(card);
    globalNum++;
  });

  // Typeset MathJax if loaded
  ensureMathJax().then(() => {
    if (window.MathJax && window.MathJax.typesetPromise) {
      window.MathJax.typesetPromise().catch(err => console.warn('MathJax typeset failed:', err));
    }
  });
}

// ── Select Study Option ──────────────────────────────
function selectStudyOption(btn, secKey, qIdx) {
  const card = document.getElementById(`study-card-${secKey}-${qIdx}`);
  if (!card) return;
  const allBtns = card.querySelectorAll('.study-option');
  allBtns.forEach(b => b.classList.remove('selected'));
  btn.classList.add('selected');

  if (!card.classList.contains('answer-revealed')) {
    toggleStudyAnswer(secKey, qIdx);
  }
}

// ── Toggle Individual Study Answer ───────────────────
function toggleStudyAnswer(secKey, idx) {
  const answerSection = document.getElementById(`study-answer-${secKey}-${idx}`);
  const btn = document.getElementById(`study-btn-${secKey}-${idx}`);
  const card = document.getElementById(`study-card-${secKey}-${idx}`);

  if (!answerSection) return;

  const isRevealed = answerSection.classList.contains('revealed');

  if (isRevealed) {
    answerSection.classList.remove('revealed');
    if (btn) {
      btn.classList.remove('revealed');
      btn.innerHTML = `
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" class="btn-icon" width="18" height="18"><polyline points="6 9 12 15 18 9"></polyline></svg>
            Show Answer
          `;
    }
    if (card) card.classList.remove('answer-revealed');
  } else {
    answerSection.classList.add('revealed');
    if (btn) {
      btn.classList.add('revealed');
      btn.innerHTML = `
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" class="btn-icon" width="18" height="18"><polyline points="6 9 12 15 18 9"></polyline></svg>
            Hide Answer
          `;
    }
    if (card) card.classList.add('answer-revealed');
  }
}

// ── Toggle Reveal All Answers ────────────────────────
function toggleRevealAllStudyAnswers() {
  studyAllRevealed = !studyAllRevealed;

  const revealAllBtn = document.getElementById('study-reveal-all-btn');

  SECTION_ORDER.forEach(secKey => {
    const questionsArr = allQuestionsBySection[secKey] || [];
    questionsArr.forEach((q, idx) => {
      const answerSection = document.getElementById(`study-answer-${secKey}-${idx}`);
      const btn = document.getElementById(`study-btn-${secKey}-${idx}`);
      const card = document.getElementById(`study-card-${secKey}-${idx}`);

      if (!answerSection) return;

      if (studyAllRevealed) {
        answerSection.classList.add('revealed');
        if (btn) {
          btn.classList.add('revealed');
          btn.innerHTML = `
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" class="btn-icon" width="18" height="18"><polyline points="6 9 12 15 18 9"></polyline></svg>
                Hide Answer
              `;
        }
        if (card) card.classList.add('answer-revealed');
      } else {
        answerSection.classList.remove('revealed');
        if (btn) {
          btn.classList.remove('revealed');
          btn.innerHTML = `
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" class="btn-icon" width="18" height="18"><polyline points="6 9 12 15 18 9"></polyline></svg>
                Show Answer
              `;
        }
        if (card) card.classList.remove('answer-revealed');
      }
    });
  });

  if (revealAllBtn) {
    if (studyAllRevealed) {
      revealAllBtn.textContent = '\ud83d\udeab Hide All Answers';
      revealAllBtn.classList.add('all-revealed');
    } else {
      revealAllBtn.textContent = '\ud83d\udc41 Reveal All Answers';
      revealAllBtn.classList.remove('all-revealed');
    }
  }
}

// ── Study Mode Language Toggle ───────────────────────
function toggleStudyLanguage(lang) {
  if (!isLanguageAllowedForCategory(lang, selectedCategory)) {
    const studyLangToggle = document.getElementById('study-lang-toggle');
    if (studyLangToggle) studyLangToggle.value = selectedMockTestLanguage;
    return;
  }
  selectedMockTestLanguage = lang;
  renderStudyQuestions();
}

// ── Exit Study Mode ─────────────────────────────────
function exitStudyMode() {
  const studyScreen = document.getElementById('study-mode-screen');
  if (studyScreen) studyScreen.classList.add('hidden');

  // Go back to sub-category selection since we skipped test selection in study mode
  if (subScreen) {
    subScreen.classList.remove('hidden');
  }
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

// ── Event Listeners (bound dynamically when CBT DOM mounts) ──


// ── Expose functions globally for native inline HTML onclick properties ──
window.handleNextClick = handleNextClick;
window.restartQuiz = restartQuiz;
window.reattemptTest = reattemptTest;
window.selectCategory = selectCategory;
window.openExamPost = openExamPost;
window.openCategoryGroup = openCategoryGroup;
window.closeCategoryGroup = closeCategoryGroup;
window.goBackToCategories = goBackToCategories;
window.selectSubCategory = selectSubCategory;
window.loadTestsDynamically = loadTestsDynamically;
window.goBackToSubCategories = goBackToSubCategories;
window.goBackToTestSelection = goBackToTestSelection;
window.jumpToQuestion = jumpToQuestion;
window.handlePrevClick = handlePrevClick;
window.handleReviewClick = handleReviewClick;
window.confirmExitQuiz = confirmExitQuiz;
window.toggleExplanation = toggleExplanation;
window.clearResponse = clearResponse;
window.toggleLanguage = toggleLanguage;
window.toggleResultPalette = toggleResultPalette;
window.toggleResultDetailAnalyze = toggleResultDetailAnalyze;
window.toggleQuestionBookmark = toggleQuestionBookmark;
window.removeSavedBookmark = removeSavedBookmark;
window.switchMyResultsTab = switchMyResultsTab;
window.shareScorecardOnWhatsApp = shareScorecardOnWhatsApp;
window.downloadScorecardImage = downloadScorecardImage;
window.cancelInstructionsScreen = cancelInstructionsScreen;
window.adjustQuestionFontSize = adjustQuestionFontSize;
window.handleSidebarSubmitSection = handleSidebarSubmitSection;
window.setInstructionStep = setInstructionStep;
window.nextInstructionStep = nextInstructionStep;
window.prevInstructionStep = prevInstructionStep;
window.beginExamSession = beginExamSession;
window.openQuestionPaperModal = openQuestionPaperModal;
window.closeQuestionPaperModal = closeQuestionPaperModal;
window.openInstructionsModal = openInstructionsModal;
window.toggleExamFullscreen = toggleExamFullscreen;
window.openSubmitSummaryModal = openSubmitSummaryModal;
window.closeSubmitSummaryModal = closeSubmitSummaryModal;
window.confirmFinalSubmit = confirmFinalSubmit;
window.closeSectionTransitionModal = closeSectionTransitionModal;
window.confirmMoveToNextSection = confirmMoveToNextSection;
window.handleLogout = handleLogout;
window.handleGoogleLogin = handleGoogleLogin;
window.openHeaderLogin = openHeaderLogin;
window.toggleAuthMode = toggleAuthMode;
window.handlePhoneAuth = handlePhoneAuth;
window.showMyResults = showMyResults;
window.hideMyResults = hideMyResults;
window.setMode = setMode;
window.exitStudyMode = exitStudyMode;
window.toggleStudyAnswer = toggleStudyAnswer;
window.toggleRevealAllStudyAnswers = toggleRevealAllStudyAnswers;
window.toggleStudyLanguage = toggleStudyLanguage;
window.selectStudyOption = selectStudyOption;

// ── Navigation State Helpers ─────────────────────────
function pushUrlState(exam, sub, test, mode) {
  const url = new URL(window.location);
  const curExam = url.searchParams.get('exam') || '';
  const curSub = url.searchParams.get('sub') || '';
  const curTest = url.searchParams.get('test') || '';
  const curMode = url.searchParams.get('mode') || '';

  const targetExam = exam || '';
  const targetSub = sub || '';
  const targetTest = test || '';
  const targetMode = mode || (isStudyMode ? 'study' : '');

  if (targetExam !== curExam || targetSub !== curSub || targetTest !== curTest || targetMode !== curMode) {
    if (exam) url.searchParams.set('exam', exam); else url.searchParams.delete('exam');
    if (sub) url.searchParams.set('sub', sub); else url.searchParams.delete('sub');
    if (test) url.searchParams.set('test', test); else url.searchParams.delete('test');
    if (targetMode) url.searchParams.set('mode', targetMode); else url.searchParams.delete('mode');
    window.history.pushState({}, '', url);
  }
}


// ── Check URL Params for Direct Exam Linking ─────────
const initFromURL = (isPopState = false) => {
  const urlParams = new URLSearchParams(window.location.search);
  const examParam = urlParams.get('exam');
  const subParam = urlParams.get('sub');
  const testParam = urlParams.get('test');
  const modeParam = urlParams.get('mode');

  if (modeParam === 'study') {
    setMode('study');
  } else {
    setMode('mocktest');
  }

  if (isPopState) hideAllScreens();

  if (examParam && subParam && testParam) {
    selectedCategory = examParam;
    selectedSubCategory = subParam;

    // Initialize the sub-category screen state in case they navigate back
    selectCategory(examParam, null, { skipRecent: true, skipAutoLoad: true });

    if (modeParam === 'study') {
      startStudyMode(examParam, subParam, testParam, 'en');
    } else {
      fetchQuestions(examParam, subParam, testParam, 'en');
    }
  } else if (examParam && subParam) {
    selectedCategory = examParam;
    selectedSubCategory = subParam;
    selectCategory(examParam, null, { skipRecent: true, skipAutoLoad: true });
    loadTestsDynamically(examParam, subParam);
    recordRecentVisit({ exam: examParam, sub: subParam });
  } else if (examParam) {
    selectCategory(examParam, null);
  } else {
    updatePageSeo(DEFAULT_PAGE_TITLE, DEFAULT_PAGE_DESC);
    renderRecentTests();
    if (isPopState) {
      startScreen.classList.remove('hidden');
      const cards = document.querySelectorAll('.category-card');
      cards.forEach(c => c.classList.remove('selected'));
    }
  }
};

window.addEventListener('popstate', (e) => {
  if (quizScreen && !quizScreen.classList.contains('hidden')) {
    if (!confirm("Are you sure you want to exit the test? Your progress will be lost.")) {
      // User cancelled going back! Restore the URL for the quiz
      pushUrlState(selectedCategory, selectedSubCategory, selectedTestId);
      return;
    }
    removeExamStorageItem('current_answers');
    removeExamStorageItem('is_reattempting');
    clearActiveExamSession();
    if (timerInterval) {
      clearInterval(timerInterval);
      timerInterval = null;
    }
    activeSectionIndex = 0;
    currentIndex = 0;
  }
  initFromURL(true);
});

// ── Fetch Category Test Counts ───────────────────────
function applyCategoryCountBadges(countsMap) {
  if (!countsMap) return;
  const categories = document.querySelectorAll('.category-card:not(.hub-card)');
  for (const card of categories) {
    const onclickAttr = card.getAttribute('onclick');
    if (onclickAttr && onclickAttr.includes('selectCategory')) {
      const match = onclickAttr.match(/selectCategory\('([^']+)'/);
      if (match) {
        const category = match[1];
        const count = Number(countsMap[category] || 0);
        if (count > 0) {
          let badge = card.querySelector('.test-count-pill');
          if (!badge) {
            badge = document.createElement('span');
            badge.className = 'test-count-pill';
            card.appendChild(badge);
          }
          badge.textContent = `${count} ${count === 1 ? 'Test' : 'Tests'}`;
          badge.style.display = isStudyMode ? 'none' : '';
        }
      }
    }
  }
}

async function loadCategoryCounts() {
  const cachedCounts = await offlineStore.getCachedCategoryCounts();
  if (cachedCounts) {
    applyCategoryCountBadges(cachedCounts);
  }
  if (!nativeBridge.isNetworkOnline()) return;

  const categories = document.querySelectorAll('.category-card:not(.hub-card)');
  const nextCounts = { ...(cachedCounts || {}) };
  for (const card of categories) {
    const onclickAttr = card.getAttribute('onclick');
    if (onclickAttr && onclickAttr.includes('selectCategory')) {
      const match = onclickAttr.match(/selectCategory\('([^']+)'/);
      if (match) {
        const category = match[1];
        try {
          const q = query(collection(db, 'tests'), where('exam', '==', category));
          const snapshot = await getCountFromServer(q);
          const count = snapshot.data().count;
          nextCounts[category] = count;
        } catch (error) {
          console.error("Error fetching count for", category, error);
        }
      }
    }
  }
  applyCategoryCountBadges(nextCounts);
  await offlineStore.cacheCategoryCounts(nextCounts);
}

function initMocktestSearch() {
  const searchInput = document.getElementById('mocktest-search-input');
  const clearBtn = document.getElementById('mocktest-search-clear');
  const resultsBox = document.getElementById('mocktest-search-results');
  const subSearchInput = document.getElementById('sub-search-input');

  // Build searchable catalog covering departments, exams, and sub-categories
  const searchCatalog = [
    { exam: 'banking', sub: 'rrb_clerk', icon: '🌾', title: 'RRB Clerk (IBPS RRB) Free Mock Test', subtitle: 'Banking • Office Assistant Practice Tests', keywords: 'rrb clerk ibps rrb office assistant gramin bank banking' },
    { exam: 'banking', sub: 'rrb_po', icon: '🏦', title: 'RRB PO (IBPS RRB) Free Mock Test', subtitle: 'Banking • Officer Scale I, II & III', keywords: 'rrb po ibps rrb officer scale banking' },
    { exam: 'banking', sub: 'ibps_po', icon: '🏛️', title: 'IBPS PO Free Mock Test', subtitle: 'Banking • Probationary Officers', keywords: 'ibps po banking probationary officer' },
    { exam: 'banking', sub: 'ibps_clerk', icon: '📝', title: 'IBPS Clerk Free Mock Test', subtitle: 'Banking • Clerical Cadre (CSA)', keywords: 'ibps clerk banking csa' },
    { exam: 'banking', sub: 'ibps_so', icon: '👔', title: 'IBPS SO Free Mock Test', subtitle: 'Banking • Specialist Officers', keywords: 'ibps so specialist officer banking' },
    { exam: 'banking', sub: 'sbi_po', icon: '💳', title: 'SBI PO Free Mock Test', subtitle: 'Banking • State Bank of India PO', keywords: 'sbi po state bank banking' },
    { exam: 'banking', sub: 'sbi_clerk', icon: '📋', title: 'SBI Clerk Free Mock Test', subtitle: 'Banking • Junior Associates', keywords: 'sbi clerk junior associate banking' },
    { exam: 'banking', sub: 'rbi_grade_b', icon: '🪙', title: 'RBI Grade A / B Free Mock Test', subtitle: 'Banking • Reserve Bank Officers', keywords: 'rbi grade a grade b officer banking' },
    { exam: 'banking', sub: 'rbi_assistant', icon: '💼', title: 'RBI Assistant Free Mock Test', subtitle: 'Banking • Reserve Bank Clerical', keywords: 'rbi assistant banking' },
    { exam: 'banking', sub: null, icon: '🏦', title: 'All Banking Free Mock Tests', subtitle: 'Department • IBPS, RRB Clerk/PO, SBI, RBI, NABARD', keywords: 'banking bank department all reasoning quant math english subject wise' },
    { exam: 'railways', sub: 'rrb_ntpc', icon: '🚆', title: 'RRB NTPC Free Mock Test', subtitle: 'Railways • Graduate & Undergraduate Posts', keywords: 'rrb ntpc railway non technical' },
    { exam: 'railways', sub: 'rrb_group_d', icon: '🛠️', title: 'RRB Group D Free Mock Test', subtitle: 'Railways • Level-1 Posts', keywords: 'rrb group d railway level 1' },
    { exam: 'railways', sub: 'rrb_alp', icon: '🚄', title: 'RRB ALP Free Mock Test', subtitle: 'Railways • Assistant Loco Pilot', keywords: 'rrb alp assistant loco pilot railway' },
    { exam: 'railways', sub: 'rrb_technician', icon: '⚙️', title: 'RRB Technician Free Mock Test', subtitle: 'Railways • Grade I & III', keywords: 'rrb technician railway' },
    { exam: 'railways', sub: 'rpf', icon: '🛡️', title: 'RPF Constable & SI Mock Test', subtitle: 'Railways • Railway Protection Force', keywords: 'rpf constable si railway protection force' },
    { exam: 'railways', sub: null, icon: '🚆', title: 'All Railways (RRB) Free Mock Tests', subtitle: 'Department • NTPC, Group D, ALP, Tech, JE & RPF', keywords: 'railways railway rrb department' },
    { exam: 'ssc_cgl', sub: null, icon: '💼', title: 'SSC CGL Free Mock Test', subtitle: 'Central Govt • Tier-I & Tier-II', keywords: 'ssc cgl graduate level central govt' },
    { exam: 'ssc_chsl', sub: null, icon: '📄', title: 'SSC CHSL Free Mock Test', subtitle: 'Central Govt • 10+2 Level', keywords: 'ssc chsl 10+2 ldc deo central govt' },
    { exam: 'ssc_mts', sub: null, icon: '🛠️', title: 'SSC MTS & Havaldar Free Mock Test', subtitle: 'Central Govt • Matric Level', keywords: 'ssc mts havaldar central govt' },
    { exam: 'ssc_cpo', sub: null, icon: '🛡️', title: 'SSC CPO Free Mock Test', subtitle: 'Central Govt • Sub-Inspector', keywords: 'ssc cpo si delhi police capf' },
    { exam: 'ssc_gd', sub: null, icon: '🎖️', title: 'SSC GD Constable Free Mock Test', subtitle: 'Central Govt • CAPFs & Assam Rifles', keywords: 'ssc gd constable capf assam rifles' },
    { exam: 'upsc', sub: 'upsc_gs', icon: '🏛️', title: 'UPSC CSE Prelims GS Paper-I Mock Test', subtitle: 'UPSC • General Studies', keywords: 'upsc cse ias ips civil services prelims gs' },
    { exam: 'upsc', sub: 'upsc_csat', icon: '🧠', title: 'UPSC CSE Prelims CSAT Mock Test', subtitle: 'UPSC • Paper-II Aptitude', keywords: 'upsc csat paper 2 aptitude' },
    { exam: 'upsc', sub: 'upsc_cds', icon: '🎖️', title: 'UPSC CDS Free Mock Test', subtitle: 'UPSC • Combined Defence Services', keywords: 'upsc cds combined defence services ima ota' },
    { exam: 'upsc', sub: 'upsc_nda', icon: '🛡️', title: 'UPSC NDA Free Mock Test', subtitle: 'UPSC • National Defence Academy', keywords: 'upsc nda national defence academy' },
    { exam: 'upsc', sub: 'upsc_capf', icon: '⚔️', title: 'UPSC CAPF (AC) Free Mock Test', subtitle: 'UPSC • Assistant Commandant', keywords: 'upsc capf ac assistant commandant' },
    { exam: 'upsc', sub: 'upsc_epfo', icon: '📋', title: 'UPSC EPFO Free Mock Test', subtitle: 'UPSC • EO / AO & APFC', keywords: 'upsc epfo eo ao apfc' },
    { exam: 'upsc', sub: 'upsc_ies', icon: '⚙️', title: 'UPSC ESE / IES Free Mock Test', subtitle: 'UPSC • Engineering Services', keywords: 'upsc ese ies engineering services' },
    { exam: 'upsc', sub: 'upsc_cms', icon: '🩺', title: 'UPSC CMS Free Mock Test', subtitle: 'UPSC • Combined Medical Services', keywords: 'upsc cms medical services' },
    { exam: 'upsc', sub: null, icon: '🏛️', title: 'All UPSC Free Mock Tests', subtitle: 'UPSC • CSE, CDS, NDA, CAPF, EPFO, ESE & CMS', keywords: 'upsc ias ips cds nda capf epfo ese ies cms civil services' },
    { exam: 'agniveer', sub: 'agniveer_army', icon: '🪖', title: 'Agniveer Army Free Mock Test', subtitle: 'Defence • GD, Clerk, Technical & Tradesman', keywords: 'agniveer army gd clerk technical tradesman defence' },
    { exam: 'agniveer', sub: 'agniveer_navy', icon: '⚓', title: 'Agniveer Navy (SSR / MR) Mock Test', subtitle: 'Defence • Indian Navy', keywords: 'agniveer navy ssr mr defence' },
    { exam: 'agniveer', sub: 'agniveer_airforce', icon: '✈️', title: 'Agniveer Air Force Mock Test', subtitle: 'Defence • Agniveer Vayu X & Y', keywords: 'agniveer air force vayu defence' },
    { exam: 'agniveer', sub: null, icon: '🛡️', title: 'All Defence / Agniveer Free Mock Tests', subtitle: 'Defence • Army, Navy, Air Force & NDA/CDS', keywords: 'agniveer army navy air force nda cds defence' },
    { exam: 'adre', sub: null, icon: '📋', title: 'ADRE Grade 3 & 4 Free Mock Test', subtitle: 'Assam State • Direct Recruitment', keywords: 'adre grade 3 grade 4 assam direct recruitment slrc' },
    { exam: 'apsc_cce', sub: null, icon: '🎯', title: 'APSC CCE Free Mock Test', subtitle: 'Assam State • Combined Competitive Exam', keywords: 'apsc cce assam public service commission' },
    { exam: 'assam_tet', sub: 'tet_lp', icon: '🎒', title: 'Assam TET (Lower Primary) Mock Test', subtitle: 'Teaching • LP Paper-I', keywords: 'assam tet lp lower primary teaching' },
    { exam: 'assam_tet', sub: 'tet_up', icon: '🎓', title: 'Assam TET (Upper Primary) Mock Test', subtitle: 'Teaching • UP Paper-II', keywords: 'assam tet up upper primary teaching' },
    { exam: 'assam_tet', sub: 'ctet', icon: '🏫', title: 'CTET Free Mock Test', subtitle: 'Teaching • Central Teacher Eligibility Test', keywords: 'ctet teaching teacher eligibility' },
    { exam: 'assam_tet', sub: null, icon: '🎓', title: 'All Teaching / Assam TET Mock Tests', subtitle: 'Teaching • LP/UP TET, GT/PGT & CTET', keywords: 'assam tet teacher lp up gt pgt ctet teaching' },
    { exam: 'assam_police', sub: null, icon: '👮', title: 'Assam Police Free Mock Test', subtitle: 'Assam State • Constable AB/UB & SI SLPRB', keywords: 'assam police constable si slprb forest guard' },
    { exam: 'weekly_quiz', sub: 'weekly_ca', icon: '🗞️', title: 'Current Affairs', subtitle: 'Weekly Quiz • National & World News', keywords: 'weekly quiz current affairs national international' },
    { exam: 'weekly_quiz', sub: 'assam_ne_ca', icon: '🏔️', title: 'Assam & NE Pulse', subtitle: 'Weekly Quiz • State News & Bihu GK', keywords: 'weekly quiz assam northeast pulse current affairs static gk' },
    { exam: 'weekly_quiz', sub: 'banking_awareness', icon: '🏦', title: 'Banking & RBI Quiz', subtitle: 'Weekly Quiz • Repo Rate & Finance', keywords: 'weekly quiz banking rbi financial awareness repo npa' },
    { exam: 'weekly_quiz', sub: 'computer', icon: '💻', title: 'Computer Quiz', subtitle: 'Weekly Quiz • Office, Cyber & DBMS', keywords: 'weekly quiz computer knowledge awareness ms office' },
    { exam: 'weekly_quiz', sub: 'static_gk', icon: '🌍', title: 'Static GK Shots', subtitle: 'Weekly Quiz • Days, Dams & Books', keywords: 'weekly quiz static gk days dams airports folk dances' },
    { exam: 'weekly_quiz', sub: 'hindi', icon: '✍️', title: 'Hindi Booster', subtitle: 'Weekly Quiz • Vyakaran, Muhavare & Vocab', keywords: 'weekly quiz hindi vyakaran samanya hindi muhavare vilom paryayvachi' },
    { exam: 'weekly_quiz', sub: null, icon: '📚', title: 'All Weekly Quizzes (10 Subjects)', subtitle: 'Weekly Quiz • CA, Assam GK, Maths, Hindi, GS Mega, Science & Banking', keywords: 'weekly quiz current affairs assam gk math quant reasoning english hindi gs history polity geography science economy computer banking' }
  ];

  function navigateToSearchItem(exam, sub) {
    if (!exam) return;
    if (sub) {
      selectedCategory = exam;
      selectedSubCategory = sub;
      selectCategory(exam, null);
      selectSubCategory(sub);
    } else {
      selectCategory(exam, null);
    }
  }

  function renderStartSearch(queryText) {
    if (!resultsBox) return;
    const raw = (queryText || '').trim();
    if (clearBtn) clearBtn.classList.toggle('hidden', raw.length === 0);

    if (raw.length < 2) {
      resultsBox.classList.add('hidden');
      resultsBox.innerHTML = '';
      return;
    }

    const stopWords = new Set(['free', 'mock', 'test', 'tests', 'exam', 'exams', 'online', 'practice', 'series', 'for', 'in']);
    const rawTokens = raw.toLowerCase().split(/\s+/).filter(Boolean);
    const meaningfulTokens = rawTokens.filter(t => !stopWords.has(t));
    const tokens = meaningfulTokens.length > 0 ? meaningfulTokens : rawTokens;

    const matches = searchCatalog.filter(item => {
      const hay = `${item.title} ${item.subtitle} ${item.keywords}`.toLowerCase();
      return tokens.every(tok => hay.includes(tok));
    });

    resultsBox.classList.remove('hidden');
    resultsBox.innerHTML = '';

    if (matches.length === 0) {
      resultsBox.innerHTML = `<div class="mocktest-search-empty">No mock test found for "<strong>${raw.replace(/</g, '&lt;')}</strong>". Try searching e.g. <em>RRB Clerk</em>, <em>IBPS PO</em>, <em>SBI Clerk</em>, <em>RRB NTPC</em>, <em>SSC CGL</em>, or <em>Assam Police</em>.</div>`;
      return;
    }

    matches.slice(0, 8).forEach(item => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'mocktest-search-item';
      btn.setAttribute('role', 'option');
      btn.innerHTML = `
            <span class="mocktest-search-item-icon">${item.icon}</span>
            <span class="mocktest-search-item-info">
              <span class="mocktest-search-item-title">${item.title}</span>
              <span class="mocktest-search-item-sub">${item.subtitle}</span>
            </span>
          `;
      btn.onclick = () => navigateToSearchItem(item.exam, item.sub);
      resultsBox.appendChild(btn);
    });
  }

  if (searchInput) {
    searchInput.addEventListener('input', (e) => renderStartSearch(e.target.value));
    const urlQ = new URLSearchParams(window.location.search).get('q');
    if (urlQ && urlQ.trim().length >= 2) {
      searchInput.value = urlQ.trim();
      renderStartSearch(urlQ.trim());
    }
  }

  if (clearBtn && searchInput) {
    clearBtn.addEventListener('click', () => {
      searchInput.value = '';
      renderStartSearch('');
      searchInput.focus();
    });
  }

  if (subSearchInput) {
    subSearchInput.addEventListener('input', (e) => {
      if (selectedCategory) {
        renderSubCategoryGrid(selectedCategory, e.target.value);
      }
    });
  }

  // Smooth SPA navigation for crawlable popular department links
  document.querySelectorAll('.seo-dept-link').forEach(link => {
    link.addEventListener('click', (e) => {
      const exam = link.dataset.exam;
      const sub = link.dataset.sub || null;
      if (exam) {
        e.preventDefault();
        navigateToSearchItem(exam, sub);
      }
    });
  });
}

function initRecentTestsUI() {
  const clearBtn = document.getElementById('recent-clear-btn');
  if (clearBtn) {
    clearBtn.addEventListener('click', () => {
      try {
        localStorage.removeItem(RECENT_TESTS_KEY);
      } catch (e) { }
      renderRecentTests();
    });
  }
  renderRecentTests();
}

// ── Offline Download, Library & Lifecycle Management ──
async function downloadTestForOffline(category, subCategory, testId, testMeta = null, silent = false) {
  if (!category || !testId) return null;
  if (!nativeBridge.isNetworkOnline()) {
    if (!silent) showToast('Connect to the internet to download this test.', 'warning');
    return null;
  }
  try {
    const dbSubCategory = dbSubCategoryMap[subCategory] || subCategory;
    const q = query(
      collection(db, 'questions'),
      where('exam', '==', category),
      where('subCategory', '==', dbSubCategory),
      where('testId', '==', testId)
    );
    const snapshot = await getDocs(q);
    if (snapshot.empty) {
      if (!silent) showToast('No questions found to save offline.', 'warning');
      return null;
    }

    const rawQuestions = snapshot.docs.map(d => ({ id: d.id, data: d.data() }));
    const mediaCache = await offlineStore.downloadMediaMapForQuestions(rawQuestions, resolveMediaUrl);
    const saved = await offlineStore.saveDownloadedTest({
      exam: category,
      subCategory: subCategory || dbSubCategory,
      testId,
      testName: testMeta?.testName || testId,
      testMeta: testMeta || {},
      rawQuestions,
      mediaCache
    });

    await refreshOfflineStatusBanner();
    if (!silent) {
      showToast(`"${saved.testName}" saved for offline practice (${saved.questionCount} Qs).`, 'success');
    }
    return saved;
  } catch (err) {
    console.error('Error saving test offline:', err);
    if (!silent) showToast('Failed to download test for offline use.', 'error');
    return null;
  }
}

async function refreshOfflineStatusBanner() {
  const strip = document.getElementById('offline-status-strip');
  const dot = document.getElementById('offline-status-dot');
  const statusText = document.getElementById('offline-status-text');
  const savedCountEl = document.getElementById('offline-saved-count');
  const syncBtn = document.getElementById('sync-now-btn');
  const syncCountEl = document.getElementById('pending-sync-count');

  const online = nativeBridge.isNetworkOnline();
  const summary = await offlineStore.getOfflineStorageSummary();

  if (savedCountEl) savedCountEl.textContent = String(summary.downloadedCount);
  if (syncCountEl) syncCountEl.textContent = String(summary.pendingResultsCount);

  if (strip) strip.classList.toggle('is-offline', !online);
  if (dot) {
    dot.classList.toggle('online', online);
    dot.classList.toggle('offline', !online);
  }
  if (statusText) {
    if (!online) {
      statusText.textContent = summary.downloadedCount > 0
        ? `Offline Mode · ${summary.downloadedCount} ${summary.downloadedCount === 1 ? 'test' : 'tests'} ready`
        : 'Offline Mode · Download tests while online to practice';
    } else if (summary.pendingResultsCount > 0) {
      statusText.textContent = `Online · ${summary.pendingResultsCount} offline result(s) waiting to sync`;
    } else {
      statusText.textContent = 'Online · Save tests for offline practice';
    }
  }
  if (syncBtn) {
    syncBtn.classList.toggle('hidden', summary.pendingResultsCount === 0);
  }
}

function formatBytesHuman(bytes) {
  const num = Number(bytes) || 0;
  if (num < 1024) return `${num} B`;
  if (num < 1024 * 1024) return `${(num / 1024).toFixed(1)} KB`;
  return `${(num / (1024 * 1024)).toFixed(2)} MB`;
}

async function renderOfflineLibrary() {
  const listEl = document.getElementById('offline-library-list');
  const emptyEl = document.getElementById('offline-library-empty');
  const badgeEl = document.getElementById('offline-storage-badge');
  const clearAllBtn = document.getElementById('offline-clear-all-btn');
  if (!listEl) return;

  const items = await offlineStore.listDownloadedTests();
  const totalBytes = items.reduce((s, x) => s + (Number(x.sizeBytes) || 0), 0);
  if (badgeEl) badgeEl.textContent = `${items.length} Saved · ${formatBytesHuman(totalBytes)}`;
  if (clearAllBtn) clearAllBtn.classList.toggle('hidden', items.length === 0);

  listEl.innerHTML = '';
  if (items.length === 0) {
    if (emptyEl) emptyEl.classList.remove('hidden');
    return;
  }
  if (emptyEl) emptyEl.classList.add('hidden');

  items.forEach(item => {
    const catName = categoryNames[item.exam] || (item.exam || '').toUpperCase();
    const subName = (item.subCategory || '').replace(/_/g, ' ');
    const card = document.createElement('div');
    card.className = 'offline-pack-card';
    card.innerHTML = `
      <div class="offline-pack-top">
        <div>
          <div class="offline-pack-title">${item.testName || item.testId}</div>
          <div class="offline-pack-meta">${catName} · ${subName} · ${item.questionCount || 0} Questions · ${formatBytesHuman(item.sizeBytes)}</div>
        </div>
      </div>
      <div class="offline-pack-actions">
        <button type="button" class="offline-pill-btn primary pack-start-btn">📝 Start Mock</button>
        <button type="button" class="offline-pill-btn pack-study-btn">📖 Study</button>
        <button type="button" class="offline-pill-btn danger pack-delete-btn">🗑 Remove</button>
      </div>
    `;

    card.querySelector('.pack-start-btn').onclick = () => {
      removeExamStorageItem('current_answers');
      removeExamStorageItem('is_reattempting');
      clearActiveExamSession();
      selectedCategory = item.exam;
      selectedSubCategory = item.subCategory;
      selectedTestTitle = item.testName || '';
      selectedTestMeta = offlineStore.hydrateSerializedValue(item.testMeta || {});
      const structCfg = getExamStructureConfig(item.exam, item.subCategory, selectedTestMeta);
      timingMode = structCfg.timingMode;
      hideAllScreens();
      fetchQuestions(item.exam, item.subCategory, item.testId, 'en', {
        testName: item.testName,
        testMeta: selectedTestMeta,
        keepTimingMode: true,
        forceFreshStart: true
      });
    };

    card.querySelector('.pack-study-btn').onclick = () => {
      selectedCategory = item.exam;
      selectedSubCategory = item.subCategory;
      hideAllScreens();
      startStudyMode(item.exam, item.subCategory, item.testId, 'en');
    };

    card.querySelector('.pack-delete-btn').onclick = async () => {
      await offlineStore.deleteDownloadedTestByKey(item.key);
      await refreshOfflineStatusBanner();
      await renderOfflineLibrary();
      showToast('Removed test from offline storage.', 'info');
    };

    listEl.appendChild(card);
  });
}

async function openOfflineLibrary() {
  if (profileDropdown) profileDropdown.classList.remove('open');
  hideAllScreens();
  const libScreen = document.getElementById('offline-library-screen');
  if (libScreen) libScreen.classList.remove('hidden');
  await renderOfflineLibrary();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function closeOfflineLibrary() {
  const libScreen = document.getElementById('offline-library-screen');
  if (libScreen) libScreen.classList.add('hidden');
  if (startScreen) startScreen.classList.remove('hidden');
  renderRecentTests();
  refreshOfflineStatusBanner();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function confirmClearOfflineLibrary() {
  showCustomConfirm('Remove all downloaded offline tests from this device?', async () => {
    await offlineStore.clearAllDownloadedTests();
    await refreshOfflineStatusBanner();
    await renderOfflineLibrary();
    showToast('Cleared all offline tests.', 'info');
  });
}

function checkResumeBanner() {
  const banner = document.getElementById('resume-exam-banner');
  const titleEl = document.getElementById('resume-exam-title');
  const subEl = document.getElementById('resume-exam-sub');
  if (!banner) return;

  try {
    const raw = getExamStorageItem(ACTIVE_EXAM_SESSION_KEY);
    if (!raw) {
      banner.classList.add('hidden');
      return;
    }
    const sess = JSON.parse(raw);
    if (!sess || !sess.exam || !sess.sub || !sess.test) {
      banner.classList.add('hidden');
      return;
    }
    if (titleEl) {
      titleEl.textContent = `Resume: ${sess.testName || sess.test}`;
    }
    if (subEl) {
      const catName = categoryNames[sess.exam] || sess.exam.toUpperCase();
      const minsLeft = Number.isFinite(Number(sess.sectionTimeLeft)) && Number(sess.sectionTimeLeft) > 0
        ? ` · ${Math.ceil(Number(sess.sectionTimeLeft) / 60)}m left`
        : '';
      subEl.textContent = `${catName}${minsLeft}`;
    }
    banner.classList.remove('hidden');
  } catch (e) {
    banner.classList.add('hidden');
  }
}

function resumeInterruptedExam() {
  try {
    const raw = getExamStorageItem(ACTIVE_EXAM_SESSION_KEY);
    if (!raw) return;
    const sess = JSON.parse(raw);
    if (!sess || !sess.exam || !sess.sub || !sess.test) return;
    hideAllScreens();
    fetchQuestions(sess.exam, sess.sub, sess.test, sess.lang || 'en', {
      testName: sess.testName || sess.test
    });
  } catch (e) {
    showToast('Could not resume previous exam session.', 'error');
  }
}

function discardInterruptedExam() {
  removeExamStorageItem('current_answers');
  removeExamStorageItem('is_reattempting');
  clearActiveExamSession();
  checkResumeBanner();
}

function handleAppBackNavigation({ exitApp } = {}) {
  if (loginModal && !loginModal.classList.contains('hidden')) {
    dismissLoginModal();
    return;
  }
  const submitModal = document.getElementById('submit-summary-modal');
  if (submitModal && !submitModal.classList.contains('hidden')) {
    closeSubmitSummaryModal();
    return;
  }
  const paperModal = document.getElementById('question-paper-modal');
  if (paperModal && !paperModal.classList.contains('hidden')) {
    closeQuestionPaperModal();
    return;
  }
  const transModal = document.getElementById('section-transition-modal');
  if (transModal && !transModal.classList.contains('hidden')) {
    closeSectionTransitionModal();
    return;
  }

  if (quizScreen && !quizScreen.classList.contains('hidden')) {
    confirmExitQuiz();
    return;
  }
  if (instructionsScreen && !instructionsScreen.classList.contains('hidden')) {
    cancelInstructionsScreen();
    return;
  }
  if (studyModeScreen && !studyModeScreen.classList.contains('hidden')) {
    exitStudyMode();
    return;
  }
  if (resultScreen && !resultScreen.classList.contains('hidden')) {
    goBackToTestSelection();
    return;
  }
  if (myResultsScreen && !myResultsScreen.classList.contains('hidden')) {
    hideMyResults();
    return;
  }
  const libScreen = document.getElementById('offline-library-screen');
  if (libScreen && !libScreen.classList.contains('hidden')) {
    closeOfflineLibrary();
    return;
  }
  if (testSelectionScreen && !testSelectionScreen.classList.contains('hidden')) {
    goBackToSubCategories();
    return;
  }
  if (subScreen && !subScreen.classList.contains('hidden')) {
    goBackToCategories();
    return;
  }
  const groupPanel = document.getElementById('category-group-panel');
  if (groupPanel && !groupPanel.classList.contains('hidden')) {
    closeCategoryGroup();
    return;
  }
  if (typeof exitApp === 'function') {
    exitApp();
  }
}

window.openOfflineLibrary = openOfflineLibrary;
window.closeOfflineLibrary = closeOfflineLibrary;
window.confirmClearOfflineLibrary = confirmClearOfflineLibrary;
window.syncPendingOfflineData = syncPendingOfflineData;
window.resumeInterruptedExam = resumeInterruptedExam;
window.discardInterruptedExam = discardInterruptedExam;

const APP_VERSION_CODE = 1;
const APP_VERSION_CHECK_URL = 'https://www.newjobupdates.in/data/app-version.json';
let _deferredWebInstallPrompt = null;

function initWebPwaAndServiceWorker() {
  if (nativeBridge.isCapacitorApp()) return;

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('/sw.js').catch((err) => {
      console.warn('ServiceWorker registration skipped:', err?.message || err);
    });
  }

  const installBtn = document.getElementById('web-pwa-install-btn');
  const installBanner = document.getElementById('install-app-banner');

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    _deferredWebInstallPrompt = e;
    if (installBtn) installBtn.classList.remove('hidden');
  });

  if (installBtn) {
    installBtn.addEventListener('click', async () => {
      if (!_deferredWebInstallPrompt) {
        window.location.href = '/app';
        return;
      }
      _deferredWebInstallPrompt.prompt();
      const choice = await _deferredWebInstallPrompt.userChoice;
      if (choice?.outcome === 'accepted') {
        if (installBanner) installBanner.classList.add('hidden');
        showToast('MockOla installed! You can now launch it from your home screen.', 'success');
      }
      _deferredWebInstallPrompt = null;
    });
  }

  window.addEventListener('appinstalled', () => {
    if (installBanner) installBanner.classList.add('hidden');
  });
}

async function checkForAppUpdate() {
  if (!nativeBridge.isCapacitorApp() || !nativeBridge.isNetworkOnline()) return;
  try {
    const resp = await fetch(APP_VERSION_CHECK_URL, { cache: 'no-store' });
    if (!resp.ok) return;
    const info = await resp.json();
    const remoteCode = Number(info?.versionCode || 0);
    if (remoteCode > APP_VERSION_CODE && info?.apkUrl) {
      const banner = document.getElementById('app-update-banner');
      const titleEl = document.getElementById('app-update-title');
      const subEl = document.getElementById('app-update-sub');
      const updateBtn = document.getElementById('app-update-btn');
      const dismissBtn = document.getElementById('app-update-dismiss-btn');
      if (!banner) return;

      if (titleEl) titleEl.textContent = `Update Available (v${info.versionName || remoteCode})`;
      if (subEl) subEl.textContent = info.changelog || 'Tap Update to download the latest MockOla APK';
      if (updateBtn) {
        updateBtn.onclick = () => nativeBridge.openExternalUrl(info.apkUrl);
      }
      if (dismissBtn) {
        dismissBtn.onclick = () => banner.classList.add('hidden');
      }
      banner.classList.remove('hidden');
    }
  } catch (err) {
    // Non-fatal
  }
}

function rewriteLocalPortalAndToolLinks() {
  const isNative = nativeBridge.isCapacitorApp() || Boolean(window.__MOCKOLA_LOCAL_MATHJAX__);
  const isLocalHost = window.location.hostname === 'localhost'
    || window.location.hostname === '127.0.0.1'
    || window.location.protocol === 'file:';
  if (!isNative && !isLocalHost) return;

  const toolBase = isNative ? './tools' : '/tools';
  const toolMap = {
    '/student-tools': `${toolBase}/student-tools.html`,
    '/tools': `${toolBase}/student-tools.html`,
    '/bg-remover': `${toolBase}/bg-remover.html`,
    '/background-remover': `${toolBase}/bg-remover.html`,
    '/image-to-pdf': `${toolBase}/image-to-pdf.html`,
    '/pdf-to-image': `${toolBase}/pdf-to-image.html`,
    '/compressor': `${toolBase}/compressor.html`,
    '/image-compressor': `${toolBase}/compressor.html`,
    '/pdf-compressor': `${toolBase}/compressor.html`,
    '/ssc-bmi-calculator': `${toolBase}/bmi-calculator.html`,
    '/bmi-calculator': `${toolBase}/bmi-calculator.html`,
    '/current-affairs': `${toolBase}/current-affairs.html`,
    '/age-calculator': `${toolBase}/age-calculator.html`,
    '/cutoff-predictor': `${toolBase}/cutoff-predictor.html`
  };

  document.querySelectorAll('a[href]').forEach((a) => {
    const rawHref = a.getAttribute('href') || '';
    if (!rawHref.startsWith('/')) return;

    const cleanPath = rawHref.split(/[?#]/)[0].replace(/\/+$/, '') || '/';
    const suffix = rawHref.slice(rawHref.split(/[?#]/)[0].length);

    if (toolMap[cleanPath]) {
      a.href = toolMap[cleanPath] + suffix;
      return;
    }

    if (cleanPath.startsWith('/mockola/')) {
      const slug = cleanPath.slice('/mockola/'.length);
      if (slug) {
        a.href = isNative
          ? `https://www.newjobupdates.in/mockola/${slug}${suffix}`
          : `/mock-test/exams/${slug}.html${suffix}`;
      }
      return;
    }

    if (cleanPath === '/mockola') {
      a.href = (isNative ? './index.html' : '/mock-test/mocktest.html') + suffix;
      return;
    }

    if (isNative && cleanPath === '/') {
      a.href = 'https://www.newjobupdates.in/';
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
    }
  });
}

function bootMockOlaApp() {
  rewriteLocalPortalAndToolLinks();
  nativeBridge.initCapacitorNativeFeatures({
    onBackPressed: handleAppBackNavigation,
    onAppResume: () => {
      refreshOfflineStatusBanner();
      if (nativeBridge.isNetworkOnline() && currentUser) {
        syncPendingOfflineData(false);
      }
    },
    onNetworkChange: (connected) => {
      refreshOfflineStatusBanner();
      if (connected) {
        showToast('Back online! Syncing any pending offline results...', 'info');
        syncPendingOfflineData(false);
        loadCategoryCounts();
        checkForAppUpdate();
      } else {
        showToast('You are offline. Saved tests remain available in Offline Tests.', 'warning');
      }
    }
  });

  initWebPwaAndServiceWorker();
  initRecentTestsUI();
  initFromURL(false);
  initMocktestSearch();
  loadCategoryCounts();
  refreshOfflineStatusBanner();
  checkResumeBanner();
  checkForAppUpdate();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', bootMockOlaApp);
} else {
  bootMockOlaApp();
}

// ── My Results Screen ────────────────────────────────
const myResultsScreen = document.getElementById('my-results-screen');
const myResultsLoading = document.getElementById('my-results-loading');
const myResultsEmpty = document.getElementById('my-results-empty');
const myResultsList = document.getElementById('my-results-list');
const myResultsBackBtn = document.getElementById('my-results-back-btn');
const dropdownResult = document.getElementById('dropdown-result');
const offlineLibraryScreen = document.getElementById('offline-library-screen');

const studyModeScreen = document.getElementById('study-mode-screen');

function hideAllScreens() {
  exitCbtWorkstationMode();
  [startScreen, subScreen, testSelectionScreen, instructionsScreen, quizScreen, resultScreen, myResultsScreen, studyModeScreen, offlineLibraryScreen]
    .forEach(s => { if (s) s.classList.add('hidden'); });
}

async function showMyResults() {
  // Close the profile dropdown
  if (profileDropdown) profileDropdown.classList.remove('open');

  const localHistory = await offlineStore.listLocalResults(currentUser?.uid || null);
  const savedBookmarks = getSavedBookmarks();
  if (!currentUser && localHistory.length === 0 && savedBookmarks.length === 0) {
    showLoginModal(null);
    return;
  }

  hideAllScreens();
  myResultsScreen.classList.remove('hidden');
  syncBookmarksCountBadge();
  switchMyResultsTab(localHistory.length === 0 && !currentUser && savedBookmarks.length > 0 ? 'bookmarks' : 'history');
  myResultsLoading.classList.remove('hidden');
  myResultsEmpty.classList.add('hidden');
  myResultsList.innerHTML = '';
  const trendsBox = document.getElementById('my-results-trends');
  if (trendsBox) trendsBox.classList.add('hidden');
  window.scrollTo({ top: 0, behavior: 'smooth' });

  const toMillis = (r) => {
    if (r?.submittedAt?.toDate) return r.submittedAt.toDate().getTime();
    return Number(r?.submittedAtMs || r?.savedLocallyAt || 0);
  };

  try {
    const mergedByKey = new Map();
    if (currentUser && nativeBridge.isNetworkOnline()) {
      const scoresQuery = query(
        collection(db, 'scores'),
        where('userId', '==', currentUser.uid)
      );
      const snapshot = await getDocs(scoresQuery);
      snapshot.forEach(docSnap => {
        const data = docSnap.data();
        mergedByKey.set(docSnap.id, { id: docSnap.id, synced: true, ...data });
      });
    }

    localHistory.forEach(item => {
      const k = item.key || `${item.userId || 'offline'}_${item.exam}_${item.subCategory || 'default'}_${item.testId || ''}`;
      if (!mergedByKey.has(k) || !item.synced) {
        mergedByKey.set(k, { id: k, ...item });
      }
    });

    const results = Array.from(mergedByKey.values()).sort((a, b) => toMillis(b) - toMillis(a));
    myResultsLoading.classList.add('hidden');

    if (results.length === 0) {
      if (!document.getElementById('mr-tab-bookmarks')?.classList.contains('active')) {
        myResultsEmpty.classList.remove('hidden');
      }
      renderMyResultsTrends([]);
      return;
    }

    renderMyResultsTrends(results);
    renderMyResults(results);
  } catch (error) {
    console.error('Error fetching results online, showing local history:', error);
    myResultsLoading.classList.add('hidden');
    if (localHistory.length > 0) {
      renderMyResultsTrends(localHistory);
      renderMyResults(localHistory);
      showToast('Showing locally saved results (offline).', 'info');
      return;
    }
    myResultsList.innerHTML = `
          <div class="my-results-empty">
            <div class="empty-icon">⚠️</div>
            <h3>Something went wrong</h3>
            <p>Could not load your results. Please check your connection and try again.</p>
          </div>`;
  }
};

function renderMyResults(results) {
  myResultsList.innerHTML = '';

  results.forEach(r => {
    const examName = categoryNames[r.exam] || (r.exam || '').toUpperCase();
    const subName = (r.subCategory || '').replace(/_/g, ' ');
    const testId = r.testId || '';
    const totalQ = r.totalQuestions || 0;
    const attempted = r.attempted || 0;
    const correct = r.correct || 0;
    const wrong = r.wrong || 0;
    const score = typeof r.score === 'number' ? r.score : 0;
    const fallbackScheme = getMarkingScheme(r.exam, r.subCategory);
    const totalMarks = r.totalMarks || (totalQ * fallbackScheme.positive);
    const percentage = r.percentage != null
      ? (typeof r.percentage === 'number' ? r.percentage : parseFloat(r.percentage))
      : (totalMarks > 0 ? (score / totalMarks) * 100 : 0);
    const pctDisplay = Math.max(0, Math.min(100, percentage)).toFixed(1);

    // Format date
    let dateStr = '—';
    const rawDateMs = r.submittedAt?.toDate ? r.submittedAt.toDate().getTime() : Number(r.submittedAtMs || r.savedLocallyAt || 0);
    if (rawDateMs > 0) {
      const d = new Date(rawDateMs);
      dateStr = d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
        + ' · ' + d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
    }
    const pendingSyncHtml = r.synced === false
      ? '<span class="result-sync-pill">Pending Sync</span>'
      : '';

    const card = document.createElement('div');
    card.className = 'result-history-card';
    card.innerHTML = `
          <div class="result-card-header">
            <div>
              <div class="result-card-exam">${examName}${pendingSyncHtml}</div>
              ${testId ? `<div class="result-card-test-id">${testId}</div>` : ''}
            </div>
            <span class="result-card-badge">${subName || 'Test'}</span>
          </div>

          <div class="result-card-percentage">
            <div class="percentage-bar-track">
              <div class="percentage-bar-fill" style="width: ${pctDisplay}%"></div>
            </div>
            <span class="percentage-text">${pctDisplay}%</span>
          </div>

          <div class="result-card-stats">
            <div class="result-stat-item stat-score">
              <span class="stat-value">${score.toFixed(1)}</span>
              <span class="stat-label">Score</span>
            </div>
            <div class="result-stat-item stat-correct">
              <span class="stat-value">${correct}</span>
              <span class="stat-label">Correct</span>
            </div>
            <div class="result-stat-item stat-wrong">
              <span class="stat-value">${wrong}</span>
              <span class="stat-label">Wrong</span>
            </div>
            <div class="result-stat-item">
              <span class="stat-value">${attempted}/${totalQ}</span>
              <span class="stat-label">Attempt</span>
            </div>
          </div>

          <div class="result-card-footer">
            <span class="result-card-date">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>
              </svg>
              ${dateStr}
            </span>
            <div style="display: flex; gap: 8px;">
              <button class="result-card-action review-test-btn" data-exam="${r.exam || ''}" data-sub="${r.subCategory || ''}" data-test="${testId}">Review</button>
              <button class="result-card-action retake-test-btn" data-exam="${r.exam || ''}" data-sub="${r.subCategory || ''}" data-test="${testId}">Retake</button>
            </div>
          </div>`;

    // Wire up Review button
    const reviewBtn = card.querySelector('.review-test-btn');
    if (reviewBtn) {
      reviewBtn.addEventListener('click', function () {
        const exam = this.dataset.exam;
        const sub = this.dataset.sub;
        const test = this.dataset.test;
        if (exam && sub && test) {
          setExamStorageItem('is_reattempting', 'false');
          hideAllScreens();
          fetchQuestions(exam, sub, test, selectedMockTestLanguage);
        }
      });
    }

    // Wire up Retake button (shows Instructions before starting reattempt)
    const retakeBtn = card.querySelector('.retake-test-btn');
    if (retakeBtn) {
      retakeBtn.addEventListener('click', function () {
        const exam = this.dataset.exam;
        const sub = this.dataset.sub;
        const test = this.dataset.test;
        if (exam && sub && test) {
          removeExamStorageItem('current_answers');
          clearActiveExamSession();
          setExamStorageItem('is_reattempting', 'true');
          hideAllScreens();
          fetchQuestions(exam, sub, test, selectedMockTestLanguage, { forceFreshStart: true });
        }
      });
    }

    myResultsList.appendChild(card);
  });
}

function hideMyResults() {
  if (myResultsScreen) myResultsScreen.classList.add('hidden');
  if (startScreen) startScreen.classList.remove('hidden');
  closeCategoryGroup();
  renderRecentTests();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

// ── My Results Event Listeners ────────────────────────
if (dropdownResult) dropdownResult.addEventListener('click', showMyResults);
if (myResultsBackBtn) myResultsBackBtn.addEventListener('click', hideMyResults);

// ── Theme Toggle Event Listener ──────────────────────
const themeToggleBtn = document.getElementById('theme-toggle');
if (themeToggleBtn) {
  themeToggleBtn.addEventListener('click', () => {
    document.documentElement.classList.toggle('light-theme');
    const isLight = document.documentElement.classList.contains('light-theme');
    localStorage.setItem('mocktest_theme', isLight ? 'light' : 'dark');
    nativeBridge.syncNativeStatusBar(isLight);
  });
}

// ── Toast Notification System ──────────────────────
window.showToast = function (message, type = 'info') {
  let container = document.getElementById('toast-container');
  if (!container) {
    container = document.createElement('div');
    container.id = 'toast-container';
    container.className = 'custom-toast-container';
    document.body.appendChild(container);
  }

  const toast = document.createElement('div');
  toast.className = 'custom-toast toast-' + type;

  let icon = 'ℹ️';
  if (type === 'error') icon = '❌';
  else if (type === 'warning') icon = '⚠️';
  else if (type === 'success') icon = '✅';

  toast.innerHTML = `<span class="toast-icon">${icon}</span><span class="toast-msg">${message}</span>`;

  container.appendChild(toast);

  setTimeout(() => {
    toast.classList.add('fade-out');
    toast.addEventListener('animationend', () => {
      if (toast.parentNode) toast.parentNode.removeChild(toast);
    });
  }, 4000);
};

// ── Custom Confirm Modal ────────────────────────────
window.showCustomConfirm = function (message, onConfirm) {
  const overlay = document.createElement('div');
  overlay.className = 'login-modal-overlay';
  overlay.style.zIndex = '999999';

  const modal = document.createElement('div');
  modal.className = 'login-modal';

  modal.innerHTML = `
        <div class="modal-icon" style="font-size: 2.5rem; margin-bottom: 12px;">⚠️</div>
        <h3>Are you sure?</h3>
        <p>${message}</p>
        <div style="display: flex; gap: 12px; justify-content: center;">
          <button class="confirm-yes-btn">Yes, Exit</button>
          <button class="confirm-no-btn">Cancel</button>
        </div>
      `;

  overlay.appendChild(modal);
  document.body.appendChild(overlay);

  modal.querySelector('.confirm-yes-btn').addEventListener('click', () => {
    document.body.removeChild(overlay);
    if (onConfirm) onConfirm();
  });

  modal.querySelector('.confirm-no-btn').addEventListener('click', () => {
    document.body.removeChild(overlay);
  });
};
