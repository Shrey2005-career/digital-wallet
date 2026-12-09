const $ = selector => document.querySelector(selector);
const account = $('#account');
const form = $('form');
const amount = $('#amount');
const recipient = $('#to');
const storageKey = 'ripple.pending';
let pending = JSON.parse(sessionStorage.getItem(storageKey));
let wallets = [];
let offset = 0;
let busy = false;

function money(value) {
  const paise = BigInt(value);
  return '₹' + (paise / 100n).toLocaleString('en-IN') + '.' + String(paise % 100n).padStart(2, '0');
}

function setBusy(value) {
  busy = value;
  account.disabled = $('fieldset').disabled = value || !!pending || !wallets.length;
  $('#retry').hidden = !pending;
  $('#retry').disabled = $('#refresh').disabled = $('#more').disabled = value;
}

async function request(url, options) {
  const response = await fetch(url, { ...options, signal: AbortSignal.timeout(15000) });
  const data = await response.json();
  if (!response.ok) {
    const error = new Error(data.error?.message || 'Request failed.');
    error.rejected = response.status >= 400 && response.status < 500 && !!data.error?.code;
    throw error;
  }
  return data;
}

function renderEntry(entry) {
  const incoming = entry.toId === Number(account.value);
  const otherId = incoming ? entry.fromId : entry.toId;
  const other = wallets.find(wallet => wallet.id === otherId);
  const row = document.createElement('li');
  const icon = document.createElement('i');
  icon.textContent = incoming ? '↙' : '↗';
  const label = document.createElement('div');
  label.textContent = other ? (incoming ? 'From ' : 'To ') + other.name : 'Bank deposit';
  const time = document.createElement('small');
  time.textContent = new Date(entry.createdAt).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
  label.append(time);
  const value = document.createElement('b');
  value.textContent = (incoming ? '+' : '−') + money(entry.amountPaise);
  if (incoming) value.className = icon.className = 'credit';
  row.append(icon, label, value);
  $('ul').append(row);
}

async function load(more = false) {
  setBusy(true);
  $('#notice').textContent = 'Loading…';
  try {
    if (!more) {
      offset = 0;
      $('ul').replaceChildren();
      $('#more').hidden = true;
      $('#balance').textContent = '—';
      $('#owner').textContent = '';
      const selected = pending?.id || Number(account.value);
      const to = recipient.value;
      wallets = await request('/api/wallets');
      const current = wallets.find(wallet => wallet.id === selected) || wallets[0];
      const option = wallet => new Option(wallet.name, wallet.id);
      account.replaceChildren(...wallets.map(option));
      account.value = current.id;
      recipient.replaceChildren(...wallets.filter(wallet => wallet !== current).map(option));
      if (to && to !== account.value) recipient.value = to;
      $('#balance').textContent = money(current.balancePaise);
      $('#owner').textContent = current.name + ' · Wallet #' + current.id;
    }
    const entries = await request('/api/wallets/' + account.value + '/history?limit=20&offset=' + offset);
    entries.forEach(renderEntry);
    offset += entries.length;
    $('#more').hidden = entries.length < 20;
    $('#notice').textContent = offset ? '' : 'No transactions yet. Add money to get started.';
  } catch {
    $('#notice').textContent = 'Could not load wallet data. Try Refresh.';
  } finally {
    setBusy(false);
  }
}

function message(text, error = false) {
  $('#message').textContent = text;
  $('#message').classList.toggle('error', error);
}

function showPending() {
  message('Payment status unknown. Retry the same ' + money(pending.body.amountPaise) +
    (pending.body.toId ? ' transfer to wallet #' + pending.body.toId : ' deposit') +
    ' to confirm it safely.', true);
}

async function pay() {
  setBusy(true);
  message('Processing…');
  try {
    await request('/api/wallets/' + pending.id + '/' + pending.mode, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Idempotency-Key': pending.key },
      body: JSON.stringify(pending.body)
    });
    message(money(pending.body.amountPaise) + (pending.body.toId ? ' sent.' : ' added.'));
    amount.value = '';
  } catch (error) {
    if (!error.rejected) {
      showPending();
      setBusy(false);
      return;
    }
    message(error.message, true);
  }
  sessionStorage.removeItem(storageKey);
  pending = null;
  await load();
}

form.onsubmit = event => {
  event.preventDefault();
  if (busy || pending) return;
  const input = amount.value.trim();
  if (!/^\d+(\.\d{1,2})?$/.test(input)) return message('Enter a rupee amount with up to two decimal places.', true);
  const [whole, fraction = ''] = input.split('.');
  const paise = BigInt(whole + fraction.padEnd(2, '0'));
  if (!paise) return message('Enter an amount greater than zero.', true);
  const body = { amountPaise: String(paise) };
  const mode = form.elements.mode.value;
  if (mode === 'transfers') body.toId = Number(recipient.value);
  pending = { key: crypto.randomUUID(), id: Number(account.value), mode, body };
  sessionStorage.setItem(storageKey, JSON.stringify(pending));
  pay();
};

form.onchange = event => {
  if (event.target.name !== 'mode') return;
  const send = form.elements.mode.value === 'transfers';
  $('#recipient').hidden = !send;
  $('#hint').hidden = send;
  $('#submit').textContent = send ? 'Send money' : 'Add money';
  message('');
};
for (const button of document.querySelectorAll('.presets button')) {
  button.onclick = () => { amount.value = button.textContent.replace(/\D/g, ''); };
}
account.onchange = () => {
  amount.value = '';
  message('');
  load();
};
$('#retry').onclick = pay;
$('#refresh').onclick = () => load();
$('#more').onclick = () => load(true);
if (pending) showPending();
load();
