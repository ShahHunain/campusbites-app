import { useEffect, useState } from 'react';
import { api, money } from './api.js';
import { ErrorMessage } from './components.jsx';

export function MenuPage({ user, cart, setCart, goLogin, goRegister, goOrders }) {
  const [items, setItems] = useState(null);
  const [category, setCategory] = useState('All');
  const [q, setQ] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState(null);
  const [placed, setPlaced] = useState(null);
  const [busy, setBusy] = useState(false);

  // Only student accounts can order. Guests may browse; canteen staff manage the menu instead.
  const canOrder = user && user.role === 'student';

  useEffect(() => {
    api('/menu')
      .then((d) => setItems(d.data))
      .catch((e) => setError(e));
  }, []);

  if (!items) return <p className="center">{error ? error.message : 'Loading menu…'}</p>;

  const categories = ['All', ...new Set(items.map((i) => i.category))];
  const visible = items.filter(
    (i) =>
      (category === 'All' || i.category === category) &&
      `${i.name} ${i.description}`.toLowerCase().includes(q.toLowerCase())
  );
  const cartLines = Object.entries(cart)
    .map(([id, qty]) => ({ item: items.find((i) => i.id === Number(id)), qty }))
    .filter((l) => l.item);
  const total = cartLines.reduce((sum, l) => sum + l.item.price * l.qty, 0);

  const change = (id, delta) => {
    setPlaced(null);
    const next = { ...cart };
    next[id] = Math.min((next[id] || 0) + delta, 20);
    if (next[id] <= 0) delete next[id];
    setCart(next);
  };

  async function placeOrder() {
    setBusy(true);
    setError(null);
    try {
      const body = { items: cartLines.map((l) => ({ menuItemId: l.item.id, quantity: l.qty })) };
      if (note.trim()) body.note = note.trim();
      const data = await api('/orders', { method: 'POST', body });
      setPlaced(data.data);
      setCart({});
      setNote('');
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      {!user && (
        <div className="notice" role="note">
          You are browsing as a guest.{' '}
          <button className="link" onClick={goLogin}>
            Log in
          </button>{' '}
          or{' '}
          <button className="link" onClick={goRegister}>
            create an account
          </button>{' '}
          to place an order.
        </div>
      )}
      {user && !canOrder && (
        <div className="notice" role="note">
          You are signed in as canteen staff. Orders are placed from student accounts. Manage orders and the menu under Admin.
        </div>
      )}
    <div className={canOrder ? 'layout' : 'layout single'}>
      <section>
        <div className="toolbar">
          <div className="tabs">
            {categories.map((c) => (
              <button key={c} className={c === category ? 'tab active' : 'tab'} onClick={() => setCategory(c)}>
                {c}
              </button>
            ))}
          </div>
          <input
            className="search"
            placeholder="Search the menu"
            aria-label="Search the menu"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </div>
        <div className="grid">
          {visible.map((i) => (
            <div className="card item" key={i.id}>
              <h3>{i.name}</h3>
              <p className="muted">{i.description}</p>
              <div className="row">
                <strong>{money(i.price)}</strong>
                {canOrder && (
                  <button className="secondary" aria-label={`Add ${i.name}`} onClick={() => change(i.id, 1)}>
                    + Add
                  </button>
                )}
              </div>
            </div>
          ))}
          {visible.length === 0 && <p className="muted">Nothing matches your search.</p>}
        </div>
      </section>

      {canOrder && (
        <aside className="card cart">
          <h2>Your order</h2>
          {cartLines.length === 0 && <p className="muted">Your cart is empty.</p>}
          {cartLines.map(({ item, qty }) => (
            <div className="line" key={item.id}>
              <span>{item.name}</span>
              <span className="qty">
                <button aria-label={`Remove one ${item.name}`} onClick={() => change(item.id, -1)}>
                  −
                </button>
                {qty}
                <button aria-label={`Add one more ${item.name}`} onClick={() => change(item.id, 1)}>
                  +
                </button>
              </span>
              <span>{money(item.price * qty)}</span>
            </div>
          ))}
          <div className="total">
            <span>Total</span>
            <strong>{money(total)}</strong>
          </div>
          {cartLines.length > 0 && (
            <input
              placeholder="Note for the kitchen (optional)"
              aria-label="Note for the kitchen"
              maxLength={200}
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          )}
          <ErrorMessage error={error} />
          <button className="primary" disabled={cartLines.length === 0 || busy} onClick={placeOrder}>
            {busy ? 'Placing order…' : 'Place order'}
          </button>
          {placed && (
            <div className="success" role="status">
              Order #{placed.id} placed for {money(placed.total)}.{' '}
              <button onClick={goOrders}>View my orders</button>
            </div>
          )}
        </aside>
      )}

    </div>
    </div>
  );
}
