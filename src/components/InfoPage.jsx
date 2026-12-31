import { useEffect } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { DEVELOPER_NAME, SUPPORT_EMAIL } from '../lib/platform';

export function ContactEmail() {
  if (!SUPPORT_EMAIL) return <span>[contact email]</span>;
  return <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>;
}

export function DeveloperName() {
  return DEVELOPER_NAME || '[developer name]';
}

export default function InfoPage({ title, children }) {
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    const previous = document.title;
    document.title = `${title} · Aridia`;
    window.scrollTo(0, 0);
    return () => { document.title = previous; };
  }, [title]);

  return (
    <div className="auth-page info-page">
      <main className="auth-card info-card">
        {location.key !== 'default' ? (
          <button type="button" className="auth-back info-back" onClick={() => navigate(-1)}>‹ Back</button>
        ) : (
          <Link className="auth-back info-back" to="/">‹ Aridia</Link>
        )}
        <h1>{title}</h1>
        {import.meta.env.DEV && (!SUPPORT_EMAIL || !DEVELOPER_NAME) && (
          <p className="auth-error">Draft: set VITE_DEVELOPER_NAME and VITE_SUPPORT_EMAIL before release.</p>
        )}
        {children}
      </main>
    </div>
  );
}
