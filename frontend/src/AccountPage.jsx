import { useState } from 'react';
import { api } from './api.js';
import { ErrorMessage } from './components.jsx';

export function AccountPage({ user }) {
  const [form, setForm] = useState({ currentPassword: '', newPassword: '' });
  const [error, setError] = useState(null);
  const [done, setDone] = useState(false);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  async function submit(e) {
    e.preventDefault();
    setError(null);
    setDone(false);
    try {
      await api('/auth/change-password', { method: 'POST', body: form });
      setDone(true);
      setForm({ currentPassword: '', newPassword: '' });
    } catch (err) {
      setError(err);
    }
  }

  return (
    <form className="card form narrow" onSubmit={submit}>
      <h2>My account</h2>
      <p className="muted">
        {user.name} ({user.email}), role: {user.role}
      </p>
      <label>
        Current password
        <input type="password" value={form.currentPassword} onChange={set('currentPassword')} required />
      </label>
      <label>
        New password
        <input type="password" value={form.newPassword} onChange={set('newPassword')} required />
      </label>
      <ErrorMessage error={error} />
      {done && <div className="success">Password updated.</div>}
      <button className="primary">Change password</button>
    </form>
  );
}
