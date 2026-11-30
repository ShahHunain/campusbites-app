export function StatusBadge({ status }) {
  return <span className={`status status-${status}`}>{status}</span>;
}

export function ErrorMessage({ error }) {
  if (!error) return null;
  return (
    <div className="error" role="alert">
      {error.message}
      {error.details && (
        <ul>
          {error.details.map((d, i) => (
            <li key={i}>{d.message}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function OrderCard({ order, showCustomer, children }) {
  return (
    <div className="card order">
      <div className="order-head">
        <strong>Order #{order.id}</strong>
        <StatusBadge status={order.status} />
      </div>
      {showCustomer && <div className="muted">Customer: {order.customer.name}</div>}
      <ul className="lines">
        {order.items.map((i) => (
          <li key={i.menuItemId}>
            {i.quantity} x {i.name}
          </li>
        ))}
      </ul>
      {order.note && <div className="muted">Note: {order.note}</div>}
      <div className="order-foot">
        <span>Rs {order.total.toLocaleString()}</span>
        <span className="muted">{new Date(order.createdAt).toLocaleString()}</span>
      </div>
      {children}
    </div>
  );
}
