import { useCallback, useEffect, useState } from 'react';
import { api } from './api.js';
import { ErrorMessage, OrderCard } from './components.jsx';

export function OrdersPage() {
  const [page, setPage] = useState(1);
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);

  const load = useCallback(() => {
    api(`/orders?page=${page}&limit=5`)
      .then(setResult)
      .catch(setError);
  }, [page]);

  // Refresh every 10 seconds so status changes made by the canteen show up
  useEffect(() => {
    load();
    const timer = setInterval(load, 10000);
    return () => clearInterval(timer);
  }, [load]);

  async function cancel(id) {
    setError(null);
    try {
      await api(`/orders/${id}/cancel`, { method: 'POST' });
      load();
    } catch (err) {
      setError(err);
    }
  }

  if (!result) return <p className="center">{error ? error.message : 'Loading orders…'}</p>;
  const pages = Math.max(1, Math.ceil(result.total / result.limit));

  return (
    <div>
      <h2>My orders</h2>
      <ErrorMessage error={error} />
      {result.data.length === 0 && <p className="muted">You have not placed any orders yet.</p>}
      <div className="grid">
        {result.data.map((o) => (
          <OrderCard key={o.id} order={o}>
            {o.status === 'placed' && (
              <button className="danger" onClick={() => cancel(o.id)}>
                Cancel order
              </button>
            )}
          </OrderCard>
        ))}
      </div>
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
    </div>
  );
}
