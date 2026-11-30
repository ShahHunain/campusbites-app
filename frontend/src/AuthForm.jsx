import { useState } from 'react';
import { api } from './api.js';
import { ErrorMessage } from './components.jsx';

export function AuthForm({ mode, onAuth, onRegistered, initialEmail = '' }) {
  const isRegister = mode === 'register';

  const [form, setForm] = useState({
    name: '',
    email: initialEmail,
    password: '',
    confirmPassword: '',
  });

  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError(null);

    try {
      if (isRegister) {
        // Validate name
        if (!/^[A-Za-z]+(?: [A-Za-z]+)*$/.test(form.name.trim())) {
          throw new Error('Name can only contain letters and spaces.');
        }

        // Validate password length
        if (form.password.length < 8) {
          throw new Error('Password must be at least 8 characters long.');
        }

        // Validate password format
        if (!/[A-Za-z]/.test(form.password) || !/[0-9]/.test(form.password)) {
          throw new Error('Password must contain at least one letter and one number.');
        }

        // Confirm password
        if (form.password !== form.confirmPassword) {
          throw new Error('Passwords do not match.');
        }

        await api('/auth/register', {
          method: 'POST',
          body: { name: form.name.trim(), email: form.email, password: form.password },
        });
        // Creating an account does not log the user in: send them to the login form
        onRegistered(form.email);
      } else {
        const data = await api('/auth/login', {
          method: 'POST',
          body: { email: form.email, password: form.password },
        });
        onAuth(data.user);
      }
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="card form narrow" onSubmit={submit}>
      <h2>{isRegister ? 'Create an account' : 'Log in'}</h2>

      {isRegister && (
        <label>
          Name
          <input
            type="text"
            value={form.name}
            onChange={set('name')}
            pattern="[A-Za-z]+( [A-Za-z]+)*"
            title="Only letters and spaces are allowed."
            maxLength={80}
            autoComplete="name"
            required
          />
        </label>
      )}

      <label>
        Email
        <input type="email" value={form.email} onChange={set('email')} autoComplete="email" required />
      </label>

      <label>
        Password
        <input
          type="password"
          value={form.password}
          onChange={set('password')}
          minLength={isRegister ? 8 : undefined}
          maxLength={72}
          autoComplete={isRegister ? 'new-password' : 'current-password'}
          required
        />
      </label>

      {isRegister && (
        <>
          <small className="muted">At least 8 characters, with a letter and a number.</small>

          <label>
            Confirm Password
            <input
              type="password"
              value={form.confirmPassword}
              onChange={set('confirmPassword')}
              maxLength={72}
              autoComplete="new-password"
              required
            />
          </label>
        </>
      )}

      <ErrorMessage error={error} />

      <button className="primary" disabled={busy}>
        {busy ? 'Please wait...' : isRegister ? 'Register' : 'Log in'}
      </button>
    </form>
  );
}
