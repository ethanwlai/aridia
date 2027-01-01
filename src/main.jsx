import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext.jsx';
import ProtectedRoute from './components/ProtectedRoute.jsx';
import LoginPage from './pages/LoginPage.jsx';
import SignupPage from './pages/SignupPage.jsx';
import ConfirmEmailPage from './pages/ConfirmEmailPage.jsx';
import ForgotPasswordPage from './pages/ForgotPasswordPage.jsx';
import ResetPasswordPage from './pages/ResetPasswordPage.jsx';
import AccountPage from './pages/AccountPage.jsx';
import RootPage from './pages/RootPage.jsx';
import SettingsPage from './pages/SettingsPage.jsx';
import PrivacyPage from './pages/PrivacyPage.jsx';
import TermsPage from './pages/TermsPage.jsx';
import SupportPage from './pages/SupportPage.jsx';
import DeleteAccountPage from './pages/DeleteAccountPage.jsx';
import NotFoundPage from './pages/NotFoundPage.jsx';
import ErrorBoundary from './components/ErrorBoundary.jsx';
import DialogHost from './components/DialogHost.jsx';
import SkipLink from './components/SkipLink.jsx';
import { initStorage } from './lib/storage';
import { initCrashReporting } from './lib/crashReporting';
import { SCREENSHOT_MODE, isAppShell, isNative, nativePlatform } from './lib/platform';
import { handleAndroidBack } from './lib/androidBack';
import '@fontsource/karla/300.css';
import '@fontsource/karla/400.css';
import '@fontsource/karla/700.css';
import '@fontsource/inter/500.css';
import './index.css';
import './pages/AuthPages.css';
import './shell.css';

const coarsePointerQuery = '(hover: none) and (pointer: coarse)';

function preventPinchZoom(event) {
  event.preventDefault();
}

function preventMultiTouchMove(event) {
  if (event.touches.length > 1) event.preventDefault();
}

function syncPinchGuard(matches) {
  if (matches) {
    document.addEventListener('gesturestart', preventPinchZoom, { passive: false });
    document.addEventListener('touchmove', preventMultiTouchMove, { passive: false });
    return;
  }
  document.removeEventListener('gesturestart', preventPinchZoom);
  document.removeEventListener('touchmove', preventMultiTouchMove);
}

if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
  const coarsePointer = window.matchMedia(coarsePointerQuery);
  syncPinchGuard(coarsePointer.matches);
  coarsePointer.addEventListener('change', (event) => syncPinchGuard(event.matches));
}

function hideSplash() {
  if (!isNative()) return;
  import('@capacitor/splash-screen').then(({ SplashScreen }) => SplashScreen.hide()).catch(() => {});
}

async function start() {
  if (isAppShell()) document.documentElement.classList.add('app-shell');
  await initStorage();
  if (SCREENSHOT_MODE) {
    const { prepareScreenshotMode } = await import('./lib/screenshotMode');
    prepareScreenshotMode();
  }
  initCrashReporting();
  if (nativePlatform() === 'android') {
    import('@capacitor/app').then(({ App }) => {
      App.addListener('backButton', () => {
        if (!handleAndroidBack()) App.exitApp();
      });
    }).catch(() => {});
  }
  render();
}

function render() {
ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <ErrorBoundary>
    <SkipLink />
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<RootPage />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/signup" element={<SignupPage />} />
          <Route path="/forgot-password" element={<ForgotPasswordPage />} />
          <Route path="/reset-password" element={<ResetPasswordPage />} />
          <Route path="/auth/confirm" element={<ConfirmEmailPage />} />
          <Route
            path="/account"
            element={(
              <ProtectedRoute>
                <AccountPage />
              </ProtectedRoute>
            )}
          />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="/privacy" element={<PrivacyPage />} />
          <Route path="/terms" element={<TermsPage />} />
          <Route path="/support" element={<SupportPage />} />
          <Route path="/delete-account" element={<DeleteAccountPage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
    </ErrorBoundary>
    <DialogHost />
  </React.StrictMode>
);
}

start().catch((err) => {
  console.error(err);
  // Starting without stored data could overwrite it, so ask for a retry.
  ReactDOM.createRoot(document.getElementById('root')).render(
    <div className="auth-page">
      <div className="auth-card" role="alert">
        <h1>Couldn&apos;t open Aridia</h1>
        <p className="auth-lead">Your saved data couldn&apos;t be read. Please try again.</p>
        <button type="button" className="auth-primary auth-block" onClick={() => window.location.reload()}>Try again</button>
      </div>
    </div>
  );
}).finally(() => {
  requestAnimationFrame(hideSplash);
  setTimeout(hideSplash, 1500);
});
