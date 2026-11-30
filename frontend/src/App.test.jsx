import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, test, vi } from 'vitest';
import App from './App.jsx';

const MENU = {
  data: [
    { id: 1, name: 'Chicken Biryani', description: 'Rice and chicken', category: 'Mains', price: 350, available: true },
    { id: 2, name: 'Doodh Patti Chai', description: 'Strong tea', category: 'Drinks', price: 60, available: true },
  ],
};
const STUDENT = { id: 5, name: 'Ayesha', email: 'ayesha@test.local', role: 'student' };
const ADMIN = { id: 1, name: 'Chef', email: 'admin@test.local', role: 'admin' };

// A tiny fake backend: records every request and answers from a lookup
function mockApi({ user = null, loginError = null, expireOrders = false } = {}) {
  const calls = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url, opts = {}) => {
      const method = opts.method || 'GET';
      const body = opts.body ? JSON.parse(opts.body) : undefined;
      calls.push({ url, method, body });
      const reply = (status, data) => ({ ok: status < 400, status, json: async () => data });
      if (url === '/api/auth/me') return user ? reply(200, { user }) : reply(401, { error: { message: 'Please log in' } });
      if (url === '/api/info') return reply(200, { version: 'abc1234', environment: 'dev', pod: 'backend-xyz' });
      if (url === '/api/menu') return reply(200, MENU);
      if (url === '/api/auth/register') {
        return reply(201, { user: { id: 9, name: 'Ayesha Khan', email: 'ayesha@test.local', role: 'student' } });
      }
      if (url === '/api/auth/login') return loginError ? reply(401, { error: { message: loginError } }) : reply(200, { user: STUDENT });
      if (url === '/api/orders' && method === 'POST') {
        return reply(201, { data: { id: 12, status: 'placed', total: 760, items: [], customer: { id: 5, name: 'Ayesha' } } });
      }
      if (url.startsWith('/api/orders') && expireOrders) return reply(401, { error: { message: 'Please log in to continue' } });
      if (url.startsWith('/api/orders')) return reply(200, { data: [], page: 1, limit: 5, total: 0 });
      return reply(404, { error: { message: `not mocked: ${url}` } });
    })
  );
  return calls;
}

afterEach(() => vi.unstubAllGlobals());

describe('CampusBites app', () => {
  test('guests can browse but cannot order: one notice at the top explains how to log in', async () => {
    const calls = mockApi();
    const user = userEvent.setup();
    render(<App />);

    expect(await screen.findByText('Chicken Biryani')).toBeInTheDocument();
    expect(screen.getByText('abc1234')).toBeInTheDocument(); // build version in the footer

    // No add-to-cart controls, no cart, and no repeated buttons on every item
    expect(screen.queryByRole('button', { name: /^Add / })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Log in to order' })).not.toBeInTheDocument();
    expect(screen.queryByText('Your order')).not.toBeInTheDocument();

    // A single notice explains it, and its link leads to the login form
    expect(screen.getByRole('note')).toHaveTextContent('You are browsing as a guest');
    await user.click(screen.getByRole('button', { name: 'create an account' }));
    expect(screen.getByRole('heading', { name: 'Create an account' })).toBeInTheDocument();
    expect(calls.some((c) => c.url === '/api/orders')).toBe(false);
  });

  test('the search box filters the menu', async () => {
    mockApi();
    const user = userEvent.setup();
    render(<App />);
    await screen.findByText('Chicken Biryani');
    await user.type(screen.getByLabelText('Search the menu'), 'chai');
    expect(screen.queryByText('Chicken Biryani')).not.toBeInTheDocument();
    expect(screen.getByText('Doodh Patti Chai')).toBeInTheDocument();
  });

  test('a logged-in student can place an order and sees a confirmation', async () => {
    const calls = mockApi({ user: STUDENT });
    const user = userEvent.setup();
    render(<App />);
    await screen.findByText('Chicken Biryani');

    await user.click(screen.getByRole('button', { name: 'Add Chicken Biryani' }));
    await user.click(screen.getByRole('button', { name: 'Add one more Chicken Biryani' }));
    await user.click(screen.getByRole('button', { name: 'Place order' }));

    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Order #12 placed'));
    expect(screen.getByRole('button', { name: 'View my orders' })).toBeInTheDocument();
    const post = calls.find((c) => c.url === '/api/orders' && c.method === 'POST');
    expect(post.body).toEqual({ items: [{ menuItemId: 1, quantity: 2 }] }); // only ids and quantities are sent, never prices
  });

  test('students see My orders but not Admin', async () => {
    mockApi({ user: STUDENT });
    render(<App />);
    await screen.findByText('Chicken Biryani');
    expect(screen.getByRole('button', { name: 'My orders' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Admin' })).not.toBeInTheDocument();
  });

  test('admins can manage but not order: no cart, no My orders, an explanation instead', async () => {
    mockApi({ user: ADMIN });
    render(<App />);
    await screen.findByText('Chicken Biryani');
    expect(screen.getByRole('button', { name: 'Admin' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'My orders' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Add / })).not.toBeInTheDocument();
    expect(screen.queryByText('Your order')).not.toBeInTheDocument();
    expect(screen.getByRole('note')).toHaveTextContent('signed in as canteen staff');
  });

  test('a failed login shows the server message and stays on the form', async () => {
    mockApi({ loginError: 'Invalid email or password' });
    const user = userEvent.setup();
    render(<App />);
    await screen.findByText('Chicken Biryani');

    await user.click(screen.getAllByRole('button', { name: 'Log in' })[0]);
    await user.type(screen.getByLabelText('Email'), 'x@test.local');
    await user.type(screen.getByLabelText('Password'), 'WrongPass1');
    await user.click(screen.getAllByRole('button', { name: 'Log in' }).pop());

    expect(await screen.findByRole('alert')).toHaveTextContent('Invalid email or password');
  });

  test('when the session expires the user is sent back to the login form with an explanation', async () => {
    mockApi({ user: STUDENT, expireOrders: true });
    const user = userEvent.setup();
    render(<App />);
    await screen.findByText('Chicken Biryani');

    await user.click(screen.getByRole('button', { name: 'My orders' }));

    expect(await screen.findByText('Your session expired. Please log in again.')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Log in' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'My orders' })).not.toBeInTheDocument();
  });

  test('registering does not log the user in: it shows the login form with a message and the email filled in', async () => {
    const calls = mockApi();
    const user = userEvent.setup();
    render(<App />);
    await screen.findByText('Chicken Biryani');

    await user.click(screen.getAllByRole('button', { name: 'Register' })[0]);
    await user.type(screen.getByLabelText('Name'), 'Ayesha Khan');
    await user.type(screen.getByLabelText('Email'), 'ayesha@test.local');
    await user.type(screen.getByLabelText('Password'), 'Secret12345');
    await user.type(screen.getByLabelText('Confirm Password'), 'Secret12345');
    await user.click(screen.getAllByRole('button', { name: 'Register' }).pop());

    expect(await screen.findByText(/Account created/)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Log in' })).toBeInTheDocument();
    expect(screen.getByLabelText('Email')).toHaveValue('ayesha@test.local');
    expect(screen.queryByRole('button', { name: 'Log out' })).not.toBeInTheDocument();
    const reg = calls.find((c) => c.url === '/api/auth/register');
    expect(reg.body).toEqual({ name: 'Ayesha Khan', email: 'ayesha@test.local', password: 'Secret12345' }); // confirm field is never sent
  });

  test('mismatched passwords are caught in the browser before any request is sent', async () => {
    const calls = mockApi();
    const user = userEvent.setup();
    render(<App />);
    await screen.findByText('Chicken Biryani');

    await user.click(screen.getAllByRole('button', { name: 'Register' })[0]);
    await user.type(screen.getByLabelText('Name'), 'Ayesha Khan');
    await user.type(screen.getByLabelText('Email'), 'ayesha@test.local');
    await user.type(screen.getByLabelText('Password'), 'Secret12345');
    await user.type(screen.getByLabelText('Confirm Password'), 'Different123');
    await user.click(screen.getAllByRole('button', { name: 'Register' }).pop());

    expect(await screen.findByRole('alert')).toHaveTextContent('Passwords do not match.');
    expect(calls.some((c) => c.url === '/api/auth/register')).toBe(false);
  });

  test('a name with digits never reaches the server', async () => {
    const calls = mockApi();
    const user = userEvent.setup();
    render(<App />);
    await screen.findByText('Chicken Biryani');

    await user.click(screen.getAllByRole('button', { name: 'Register' })[0]);
    await user.type(screen.getByLabelText('Name'), 'Ayesha123');
    await user.type(screen.getByLabelText('Email'), 'ayesha@test.local');
    await user.type(screen.getByLabelText('Password'), 'Secret12345');
    await user.type(screen.getByLabelText('Confirm Password'), 'Secret12345');
    await user.click(screen.getAllByRole('button', { name: 'Register' }).pop());

    expect(calls.some((c) => c.url === '/api/auth/register')).toBe(false);
  });
});
