import { useCallback, useEffect, useState } from 'react';
import { api, money } from './api.js';
import { ErrorMessage, OrderCard } from './components.jsx';

const NEXT = {
  placed: [['preparing', 'Start preparing']],
  preparing: [['ready', 'Mark ready']],
  ready: [['collected', 'Mark collected']],
};

function OrdersAdmin() {
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);

  const load = useCallback(() => {
    api(`/orders?limit=10&page=${page}${status ? `&status=${status}` : ''}`)
      .then(setResult)
      .catch(setError);
  }, [status, page]);

  useEffect(() => {
    load();
    const timer = setInterval(load, 10000);
    return () => clearInterval(timer);
  }, [load]);

  async function move(id, next) {
    setError(null);
    try {
      await api(`/orders/${id}/status`, { method: 'PATCH', body: { status: next } });
      load();
    } catch (err) {
      setError(err);
    }
  }

  const pages = result ? Math.max(1, Math.ceil(result.total / result.limit)) : 1;

  return (
    <div>
      <div className="toolbar">
        <label>
          Show{' '}
          <select
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
              setPage(1);
            }}
          >
            <option value="">all orders</option>
            {['placed', 'preparing', 'ready', 'collected', 'cancelled'].map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </label>
        <button onClick={load}>Refresh</button>
      </div>
      <ErrorMessage error={error} />
      {result && result.data.length === 0 && <p className="muted">No orders.</p>}
      <div className="grid">
        {result &&
          result.data.map((o) => (
            <OrderCard key={o.id} order={o} showCustomer>
              <div className="actions">
                {(NEXT[o.status] || []).map(([next, label]) => (
                  <button key={next} className="secondary" onClick={() => move(o.id, next)}>
                    {label}
                  </button>
                ))}
                {(o.status === 'placed' || o.status === 'preparing') && (
                  <button className="danger" onClick={() => move(o.id, 'cancelled')}>
                    Cancel
                  </button>
                )}
              </div>
            </OrderCard>
          ))}
      </div>
      {pages > 1 && (
        <div className="pager">
          <button disabled={page <= 1} onClick={() => setPage(page - 1)}>
            Previous
          </button>
          <span>
            Page {page} of {pages}
          </span>
          <button disabled={page >= pages} onClick={() => setPage(page + 1)}>
            Next
          </button>
        </div>
      )}
    </div>
  );
}

const EMPTY = { name: '', description: '', category: '', price: '', available: true };

function MenuAdmin() {
  const [items, setItems] = useState([]);
  const [form, setForm] = useState(EMPTY);
  const [editingId, setEditingId] = useState(null);
  const [error, setError] = useState(null);

  const load = useCallback(() => {
    api('/menu?includeUnavailable=true')
      .then((d) => setItems(d.data))
      .catch(setError);
  }, []);
  useEffect(load, [load]);

  async function save(e) {
    e.preventDefault();
    setError(null);
    const body = { ...form, price: Number(form.price) };
    try {
      if (editingId) await api(`/menu/${editingId}`, { method: 'PUT', body });
      else await api('/menu', { method: 'POST', body });
      setForm(EMPTY);
      setEditingId(null);
      load();
    } catch (err) {
      setError(err);
    }
  }

  async function toggle(item) {
    setError(null);
    try {
      const { id, ...rest } = item;
      await api(`/menu/${id}`, { method: 'PUT', body: { ...rest, available: !item.available } });
      load();
    } catch (err) {
      setError(err);
    }
  }

  const set = (k) => (e) => setForm({ ...form, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });

  return (
    <div>
      <form className="card form" onSubmit={save}>
        <h3>{editingId ? 'Edit menu item' : 'Add a menu item'}</h3>
        <div className="form-row">
          <input placeholder="Name" aria-label="Name" value={form.name} onChange={set('name')} required />
          <input placeholder="Category" aria-label="Category" list="categories" value={form.category} onChange={set('category')} required />
          <datalist id="categories">
            {[...new Set(items.map((i) => i.category))].map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
          <input
            placeholder="Price (Rs)"
            aria-label="Price"
            type="number"
            min="0"
            value={form.price}
            onChange={set('price')}
            required
          />
        </div>
        <input placeholder="Description" aria-label="Description" value={form.description} onChange={set('description')} />
        <label className="check">
          <input type="checkbox" checked={form.available} onChange={set('available')} /> Available
        </label>
        <ErrorMessage error={error} />
        <div className="actions">
          <button className="primary">{editingId ? 'Save changes' : 'Add item'}</button>
          {editingId && (
            <button
              type="button"
              onClick={() => {
                setEditingId(null);
                setForm(EMPTY);
              }}
            >
              Cancel edit
            </button>
          )}
        </div>
      </form>
      <table className="table">
        <thead>
          <tr>
            <th>Name</th>
            <th>Category</th>
            <th>Price</th>
            <th>Status</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {items.map((i) => (
            <tr key={i.id} className={i.available ? '' : 'off'}>
              <td>{i.name}</td>
              <td>{i.category}</td>
              <td>{money(i.price)}</td>
              <td>{i.available ? 'Available' : 'Disabled'}</td>
              <td className="actions">
                <button
                  onClick={() => {
                    setEditingId(i.id);
                    setForm({ name: i.name, description: i.description, category: i.category, price: String(i.price), available: i.available });
                  }}
                >
                  Edit
                </button>
                <button onClick={() => toggle(i)}>{i.available ? 'Disable' : 'Enable'}</button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function SummaryAdmin() {
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    setError(null);
    api(`/admin/summary?date=${date}`)
      .then((d) => setData(d.data))
      .catch(setError);
  }, [date]);

  return (
    <div className="card narrow">
      <label>
        Date <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
      </label>
      <ErrorMessage error={error} />
      {data && (
        <>
          <p>
            <strong>{data.totalOrders}</strong> orders, <strong>{money(data.revenue)}</strong> revenue (cancelled orders excluded)
          </p>
          <ul>
            {Object.entries(data.byStatus).map(([s, n]) => (
              <li key={s}>
                {s}: {n}
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

export function AdminPage() {
  const [tab, setTab] = useState('orders');
  const tabs = [
    ['orders', 'Orders'],
    ['menu', 'Menu'],
    ['summary', 'Daily summary'],
  ];
  return (
    <div>
      <h2>Canteen admin</h2>
      <div className="tabs">
        {tabs.map(([id, label]) => (
          <button key={id} className={id === tab ? 'tab active' : 'tab'} onClick={() => setTab(id)}>
            {label}
          </button>
        ))}
      </div>
      {tab === 'orders' && <OrdersAdmin />}
      {tab === 'menu' && <MenuAdmin />}
      {tab === 'summary' && <SummaryAdmin />}
    </div>
  );
}
