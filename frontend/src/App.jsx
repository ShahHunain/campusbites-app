import { useEffect, useState } from 'react';
import { api } from './api.js';
import { AuthForm } from './AuthForm.jsx';
import { MenuPage } from './MenuPage.jsx';
import { OrdersPage } from './OrdersPage.jsx';
import { AdminPage } from './AdminPage.jsx';
import { AccountPage } from './AccountPage.jsx';

export default function App() {
  const [user, setUser] = useState(undefined); // undefined = still checking, null = logged out
  const [view, setView] = useState('menu');
  const [info, setInfo] = useState(null);
  const [cart, setCart] = useState({});
  const [notice, setNotice] = useState(null); // { kind: 'error' | 'success', text }
  const [prefillEmail, setPrefillEmail] = useState('');

  // The API client announces an expired session; send the user back to the login page
  useEffect(() => {
    const onExpired = () => {
      setUser(null);
      setCart({});
      setView('login');
      setNotice({ kind: 'error', text: 'Your session expired. Please log in again.' });
    };
    window.addEventListener('session-expired', onExpired);
    return () => window.removeEventListener('session-expired', onExpired);
  }, []);

  useEffect(() => {
    api('/auth/me')
      .then((d) => setUser(d.user))
      .catch(() => setUser(null));
    api('/info')
      .then(setInfo)
      .catch(() => {});
  }, []);

  async function logout() {
    await api('/auth/logout', { method: 'POST' }).catch(() => {});
    setUser(null);
    setCart({});
    setView('menu');
  }

  const onAuth = (u) => {
    setUser(u);
    setNotice(null);
    setView('menu');
  };

  // Registering only creates the account. Send the user to the login form with their email filled in.
  const onRegistered = (email) => {
    setPrefillEmail(email);
    setNotice({ kind: 'success', text: 'Account created. Please log in with your new account.' });
    setView('login');
  };

  // Moving around the app clears any leftover message
  const go = (v) => {
    setNotice(null);
    setView(v);
  };

  if (user === undefined) return <p className="center">Loading…</p>;

  const nav = [['menu', 'Menu']];
  // Students follow their own orders; admins see every order under Admin
  if (user && user.role === 'student') nav.push(['orders', 'My orders']);
  if (user) nav.push(['account', 'Account']);
  if (user && user.role === 'admin') nav.push(['admin', 'Admin']);
  if (!user) nav.push(['login', 'Log in'], ['register', 'Register']);

  return (
    <div className="app">
      <header className="top">
        <div className="brand">
          <span className="logo">🍴</span>
          <strong>CampusBites - Canteen</strong>
          {info && <span className={`badge badge-${info.environment}`}>{info.environment}</span>}
        </div>
        <nav>
          {nav.map(([id, label]) => (
            <button key={id} className={id === view ? 'nav active' : 'nav'} onClick={() => go(id)}>
              {label}
            </button>
          ))}
          {user && (
            <>
              <span className="muted who">{user.name}</span>
              <button className="nav" onClick={logout}>
                Log out
              </button>
            </>
          )}
        </nav>
      </header>

      <main>
        {view === 'menu' && (
          <MenuPage
            user={user}
            cart={cart}
            setCart={setCart}
            goLogin={() => go('login')}
            goRegister={() => go('register')}
            goOrders={() => go('orders')}
          />
        )}
        {notice && !user && (view === 'login' || view === 'register') && (
          <div className={`${notice.kind === 'success' ? 'success' : 'error'} narrow notice-box`} role="status">
            {notice.text}
          </div>
        )}
        {view === 'login' && !user && <AuthForm mode="login" onAuth={onAuth} initialEmail={prefillEmail} />}
        {view === 'register' && !user && <AuthForm mode="register" onRegistered={onRegistered} />}
        {view === 'orders' && user && user.role === 'student' && <OrdersPage />}
        {view === 'account' && user && <AccountPage user={user} />}
        {view === 'admin' && user && user.role === 'admin' && <AdminPage />}
      </main>

      <footer>
        {info ? (
          <>
            Version <code>{info.version}</code> · Environment <code>{info.environment}</code> · Served by <code>{info.pod}</code>
          </>
        ) : (
          'CampusBites'
        )}
      </footer>
    </div>
  );
}
