/* Slice Station — Pizza Ordering App */

// ======================= Helpers =======================
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const peso = n => '₱' + Number(n).toLocaleString('en-PH', {minimumFractionDigits:2, maximumFractionDigits:2});
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

function toast(msg){
  const t = $('toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('show'), 2200);
}

// Supabase stores accounts and orders; only the convenience cart stays in this browser.
const config = window.SLICE_STATION_CONFIG || {};
let supabaseClient = null;
let supabaseInitPromise = null;
function initializeSupabase(){
  if(supabaseClient) return Promise.resolve(supabaseClient);
  if(!config.supabaseUrl || !config.supabaseAnonKey){
    return Promise.reject(new Error('Supabase is not configured. Add your project URL and publishable key to config.js.'));
  }
  if(!supabaseInitPromise){
    supabaseInitPromise = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      const timeout = setTimeout(() => reject(new Error('Loading the Supabase client timed out. Check your connection and reload.')), 15000);
      script.src = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/dist/umd/supabase.js';
      script.onload = () => {
        clearTimeout(timeout);
        if(!window.supabase?.createClient){
          reject(new Error('The Supabase client loaded incorrectly. Reload the page and try again.'));
          return;
        }
        try{
          supabaseClient = window.supabase.createClient(config.supabaseUrl, config.supabaseAnonKey);
          resolve(supabaseClient);
        }catch(error){
          reject(error);
        }
      };
      script.onerror = () => {
        clearTimeout(timeout);
        reject(new Error('Could not load the Supabase client. Check your connection and reload.'));
      };
      document.head.appendChild(script);
    });
  }
  return supabaseInitPromise;
}
async function getSupabaseOrShowError(){
  try{ return await initializeSupabase(); }
  catch(error){
    console.error('Supabase initialization failed:', error);
    showMsg('authMsg', 'error', error.message);
    return null;
  }
}
const cartKey = userId => `slice-cart-${userId}`;
function loadCart(userId){
  try{ return JSON.parse(localStorage.getItem(cartKey(userId)) || '[]'); }
  catch(error){ return []; }
}
function saveCartData(userId, cart){
  try{ localStorage.setItem(cartKey(userId), JSON.stringify(cart)); }
  catch(error){ throw new Error('Could not save your cart in this browser.'); }
}

function mapOrder(row){
  return {
    id: row.id,
    number: 'SS-' + String(row.order_number).padStart(4, '0'),
    userId: row.user_id,
    placedAt: Date.parse(row.created_at),
    items: row.items,
    subtotal: Number(row.subtotal),
    fee: Number(row.delivery_fee),
    total: Number(row.total),
    name: row.customer_name,
    phone: row.phone,
    address: row.address,
    notes: row.notes,
    payment: row.payment
  };
}

async function loadOrders(){
  const {data, error} = await supabaseClient.from('orders').select('*').order('created_at', {ascending:false});
  if(error) throw error;
  state.orders = data.map(mapOrder);
}

// ======================= Menu data =======================
const DELIVERY_FEE = 49;
const SIZES = {
  S: {label:'Personal 8"', add:-50},
  M: {label:'Medium 10"',  add:0},
  L: {label:'Large 12"',   add:90}
};
const CRUSTS = {
  classic: {label:'Hand-tossed', add:0},
  thin:    {label:'Thin and crispy', add:0},
  stuffed: {label:'Cheese-stuffed', add:60}
};
const EXTRAS = {
  cheese:    {label:'Extra cheese', price:35},
  pepperoni: {label:'Pepperoni',    price:45},
  bacon:     {label:'Bacon',        price:45},
  mushroom:  {label:'Mushrooms',    price:30},
  olives:    {label:'Black olives', price:30},
  pineapple: {label:'Pineapple',    price:30},
  onion:     {label:'Red onion',    price:25}
};
const PAYMENTS = {
  cod:   'Cash on delivery',
  gcash: 'GCash',
  card:  'Credit or debit card'
};
const MENU = [
  {id:'margherita', name:'Margherita',   cat:'Veggie',  price:249, tops:['tomato','basil'],
   desc:'Tomato sauce, fresh mozzarella, and basil.'},
  {id:'pepperoni',  name:'Pepperoni',    cat:'Meat',    price:299, tops:['pepperoni'],
   desc:'Loaded with crisp-edged pepperoni and mozzarella.', tag:'Best seller'},
  {id:'hawaiian',   name:'Hawaiian',     cat:'Classic', price:289, tops:['ham','pineapple'],
   desc:'Sweet pineapple and smoked ham on a creamy cheese base.'},
  {id:'fourcheese', name:'Four Cheese',  cat:'Veggie',  price:329, tops:['cheese','basil'],
   desc:'Mozzarella, cheddar, parmesan, and cream cheese.'},
  {id:'veggie',     name:'Veggie Supreme', cat:'Veggie', price:289, tops:['mushroom','olives','onion','pepper'],
   desc:'Mushrooms, olives, red onion, and green peppers.'},
  {id:'meat',       name:'Meat Lovers',  cat:'Meat',    price:349, tops:['pepperoni','bacon','ham'],
   desc:'Pepperoni, bacon, and ham for serious appetites.', tag:'Hungry? Start here'}
];
const menuById = id => MENU.find(p => p.id === id);

// ======================= Pizza drawing (inline SVG) =======================
const SPOTS = [[50,50],[34,38],[64,34],[38,63],[64,62],[26,52],[74,48],[50,26],[50,74],[30,70],[72,70],[36,26]];
function topping(kind, x, y){
  switch(kind){
    case 'pepperoni': return `<circle cx="${x}" cy="${y}" r="5.5" fill="#a8261e" stroke="#7d1812" stroke-width=".8"/>`;
    case 'mushroom':  return `<ellipse cx="${x}" cy="${y}" rx="4.5" ry="3.2" fill="#e9dcc6" stroke="#b9a785" stroke-width=".6"/>`;
    case 'olives':    return `<circle cx="${x}" cy="${y}" r="3.2" fill="#2a2a2a"/><circle cx="${x}" cy="${y}" r="1.1" fill="#f6d365"/>`;
    case 'pineapple': return `<rect x="${x-3.5}" y="${y-3.5}" width="7" height="7" rx="1" fill="#f2c230" transform="rotate(20 ${x} ${y})"/>`;
    case 'onion':     return `<circle cx="${x}" cy="${y}" r="4" fill="none" stroke="#b46cc2" stroke-width="1.6"/>`;
    case 'bacon':     return `<rect x="${x-5}" y="${y-1.8}" width="10" height="3.6" rx="1.4" fill="#d98a7b" stroke="#a85a4c" stroke-width=".6" transform="rotate(-25 ${x} ${y})"/>`;
    case 'ham':       return `<rect x="${x-4}" y="${y-3}" width="8" height="6" rx="2" fill="#f0a1a1"/>`;
    case 'pepper':    return `<circle cx="${x}" cy="${y}" r="3.8" fill="none" stroke="#3f9b4a" stroke-width="1.6"/>`;
    case 'basil':     return `<ellipse cx="${x}" cy="${y}" rx="4.6" ry="2.4" fill="#2f8f46" transform="rotate(40 ${x} ${y})"/>`;
    case 'tomato':    return `<circle cx="${x}" cy="${y}" r="4" fill="#e04b3a" stroke="#a82c1f" stroke-width=".6"/>`;
    case 'cheese':    return `<circle cx="${x}" cy="${y}" r="3" fill="#fff6c4" opacity=".95"/>`;
    default:          return '';
  }
}
function pizzaSVG(tops){
  let g = '';
  tops.forEach((kind, k) => {
    const shift = Math.floor(k / 4) * 6;
    for(let i = k % 4; i < SPOTS.length; i += 4){
      g += topping(kind, SPOTS[i][0] + (shift ? (i % 2 ? shift : -shift) : 0), SPOTS[i][1]);
    }
  });
  return `<svg viewBox="0 0 100 100" role="img" aria-label="Pizza illustration">
    <circle cx="50" cy="50" r="48" fill="#d9973f"/>
    <circle cx="50" cy="50" r="43" fill="#c8372d"/>
    <circle cx="50" cy="50" r="40" fill="#f5cf5a"/>${g}</svg>`;
}

// ======================= Pricing =======================
function unitPrice(line){
  const p = menuById(line.pizzaId);
  return p.price + SIZES[line.size].add + CRUSTS[line.crust].add +
    line.extras.reduce((a, k) => a + EXTRAS[k].price, 0);
}
const lineTotal = line => unitPrice(line) * line.qty;
const cartSubtotal = () => state.cart.reduce((a, l) => a + lineTotal(l), 0);
const cartCount = () => state.cart.reduce((a, l) => a + l.qty, 0);
function lineDescription(line){
  const parts = [SIZES[line.size].label, CRUSTS[line.crust].label];
  if(line.extras.length) parts.push('+ ' + line.extras.map(k => EXTRAS[k].label.toLowerCase()).join(', '));
  return parts.join(' · ');
}

// ======================= App state =======================
const state = { user:null, users:[], orders:[], cart:[], filter:'All', custom:null, lastOrderId:null };

async function saveCart(){ saveCartData(state.user.id, state.cart); renderCartCount(); }
function renderCartCount(){ $('cartCount').textContent = cartCount(); }

// ======================= Navigation =======================
const VIEWS = ['menu','customize','cart','checkout','confirm','orders','profile','admin'];
function go(view){
  if(view === 'checkout' && !state.cart.length){ view = 'cart'; }
  if(view === 'admin' && state.user.role !== 'admin'){ view = 'menu'; }
  VIEWS.forEach(v => $('view-' + v).hidden = v !== view);
  const navView = {customize:'menu', checkout:'cart', confirm:'orders'}[view] || view;
  document.querySelectorAll('[data-nav]').forEach(b => {
    if(b.closest('nav')){ b.toggleAttribute('aria-current', b.dataset.nav === navView); if(b.dataset.nav === navView) b.setAttribute('aria-current','page'); }
  });
  if(view === 'menu') renderMenu();
  if(view === 'cart') renderCart();
  if(view === 'checkout') renderCheckout();
  if(view === 'orders') renderOrders();
  if(view === 'profile') renderProfile();
  if(view === 'admin') renderAdmin();
  window.scrollTo(0, 0);
}
document.addEventListener('click', e => {
  const b = e.target.closest('[data-nav]');
  if(b && state.user) go(b.dataset.nav);
});

// ======================= Screen: Menu =======================
function renderMenu(){
  const first = state.user.name.split(' ')[0];
  $('greeting').textContent = `Hungry, ${first}?`;
  const cats = ['All', ...new Set(MENU.map(p => p.cat))];
  $('menuFilter').innerHTML = cats.map(c =>
    `<button type="button" data-cat="${c}" aria-pressed="${c === state.filter}">${c}</button>`).join('');
  const list = MENU.filter(p => state.filter === 'All' || p.cat === state.filter);
  $('menuGrid').innerHTML = list.map(p => `
    <article class="card">
      <div class="card-art">${pizzaSVG(p.tops)}</div>
      <div class="card-body">
        ${p.tag ? `<span class="tag">${esc(p.tag)}</span>` : ''}
        <h2>${esc(p.name)}</h2>
        <p>${esc(p.desc)}</p>
        <div class="card-foot">
          <span class="price">from ${peso(p.price + SIZES.S.add)}</span>
          <button type="button" class="btn primary small" data-customize="${p.id}">Customize</button>
        </div>
      </div>
    </article>`).join('');
}
$('menuFilter').addEventListener('click', e => {
  const b = e.target.closest('[data-cat]'); if(!b) return;
  state.filter = b.dataset.cat; renderMenu();
});
$('menuGrid').addEventListener('click', e => {
  const b = e.target.closest('[data-customize]'); if(b) openCustomize(b.dataset.customize);
});

// ======================= Screen: Customize =======================
function optHTML(type, name, value, label, price, checked){
  const priceText = price ? (price > 0 ? '+' + peso(price).replace('.00','') : '−' + peso(-price).replace('.00','')) : '';
  return `<label class="opt"><input type="${type}" name="${name}" value="${value}" ${checked ? 'checked' : ''}>
    <span>${esc(label)}<small>${priceText}</small></span></label>`;
}
function openCustomize(pizzaId){
  const p = menuById(pizzaId);
  state.custom = {pizzaId, size:'M', crust:'classic', extras:[], qty:1};
  $('customName').textContent = p.name;
  $('customDesc').textContent = p.desc;
  $('optSize').innerHTML = Object.entries(SIZES).map(([k, v]) => optHTML('radio','size',k,v.label,v.add,k === 'M')).join('');
  $('optCrust').innerHTML = Object.entries(CRUSTS).map(([k, v]) => optHTML('radio','crust',k,v.label,v.add,k === 'classic')).join('');
  $('optExtras').innerHTML = Object.entries(EXTRAS).map(([k, v]) => optHTML('checkbox','extra',k,v.label,v.price,false)).join('');
  go('customize'); updateCustomize();
}
function updateCustomize(){
  const c = state.custom, p = menuById(c.pizzaId);
  $('customArt').innerHTML = pizzaSVG([...p.tops, ...c.extras]);
  $('qVal').textContent = c.qty;
  $('addBtn').textContent = `Add to cart · ${peso(lineTotal(c))}`;
}
$('customForm').addEventListener('change', e => {
  const c = state.custom, t = e.target;
  if(t.name === 'size') c.size = t.value;
  if(t.name === 'crust') c.crust = t.value;
  if(t.name === 'extra') c.extras = [...document.querySelectorAll('input[name="extra"]:checked')].map(i => i.value);
  updateCustomize();
});
$('qMinus').onclick = () => { if(state.custom.qty > 1){ state.custom.qty--; updateCustomize(); } };
$('qPlus').onclick = () => { if(state.custom.qty < 20){ state.custom.qty++; updateCustomize(); } };
$('customForm').addEventListener('submit', async e => {
  e.preventDefault();
  const c = state.custom, key = l => [l.pizzaId, l.size, l.crust, [...l.extras].sort().join('+')].join('|');
  const same = state.cart.find(l => key(l) === key(c));
  if(same) same.qty = Math.min(20, same.qty + c.qty);
  else state.cart.push({id:uid(), pizzaId:c.pizzaId, size:c.size, crust:c.crust, extras:[...c.extras], qty:c.qty});
  await saveCart();
  toast(`${menuById(c.pizzaId).name} added to cart`);
  go('menu');
});

// ======================= Screen: Cart =======================
function totalsHTML(){
  const sub = cartSubtotal();
  return `<div class="totals">
    <div><span>Subtotal</span><span>${peso(sub)}</span></div>
    <div><span>Delivery fee</span><span>${peso(DELIVERY_FEE)}</span></div>
    <div class="grand"><span>Total</span><span>${peso(sub + DELIVERY_FEE)}</span></div></div>`;
}
function renderCart(){
  if(!state.cart.length){
    $('cartBody').innerHTML = `<div class="panel empty"><h2>Your cart is empty</h2>
      <p>Add a pizza from the menu to get started.</p>
      <button class="btn primary" type="button" data-nav="menu">Browse the menu</button></div>`;
    return;
  }
  $('cartBody').innerHTML = `<div class="cart-wrap">
    <div class="panel">${state.cart.map(l => {
      const p = menuById(l.pizzaId);
      return `<div class="line">
        <div class="line-art">${pizzaSVG([...p.tops, ...l.extras])}</div>
        <div><h3>${esc(p.name)}</h3><div class="sub">${esc(lineDescription(l))}</div>
          <div class="sub">${peso(unitPrice(l))} each</div></div>
        <div class="line-right">
          <strong class="price">${peso(lineTotal(l))}</strong>
          <div class="stepper">
            <button type="button" data-qty="-1" data-line="${l.id}" aria-label="Decrease quantity of ${esc(p.name)}">−</button>
            <output>${l.qty}</output>
            <button type="button" data-qty="1" data-line="${l.id}" aria-label="Increase quantity of ${esc(p.name)}">+</button>
          </div>
          <button type="button" class="btn small danger" data-remove="${l.id}">Remove</button>
        </div></div>`;
    }).join('')}</div>
    <aside class="panel"><h2>Order total</h2>${totalsHTML()}
      <button type="button" class="btn primary block" style="margin-top:16px" data-nav="checkout">Go to checkout</button></aside>
  </div>`;
}
$('cartBody').addEventListener('click', async e => {
  const q = e.target.closest('[data-qty]'), r = e.target.closest('[data-remove]');
  if(q){
    const l = state.cart.find(x => x.id === q.dataset.line);
    l.qty = Math.max(1, Math.min(20, l.qty + Number(q.dataset.qty)));
  }
  if(r){ state.cart = state.cart.filter(x => x.id !== r.dataset.remove); toast('Item removed'); }
  if(q || r){ await saveCart(); renderCart(); }
});

// ======================= Screen: Checkout =======================
function renderCheckout(){
  $('checkoutMsg').innerHTML = '';
  if(!$('cName').value) $('cName').value = state.user.name;
  if(!$('optPay').children.length){
    $('optPay').innerHTML = Object.entries(PAYMENTS).map(([k, v], i) =>
      `<label class="opt"><input type="radio" name="pay" value="${k}" ${i === 0 ? 'checked' : ''}><span>${esc(v)}</span></label>`).join('');
  }
  $('checkoutSummary').innerHTML = `<h2>Your order</h2>` +
    state.cart.map(l => `<div class="row"><span>${l.qty} × ${esc(menuById(l.pizzaId).name)}<br>
      <small class="muted">${esc(lineDescription(l))}</small></span><span>${peso(lineTotal(l))}</span></div>`).join('') +
    totalsHTML();
}
$('checkoutForm').addEventListener('submit', async e => {
  e.preventDefault();
  const name = $('cName').value.trim().replace(/\s+/g, ' ');
  const phone = $('cPhone').value.replace(/[\s-]/g, '');
  const address = $('cAddress').value.trim().replace(/\s+/g, ' ');
  const pay = document.querySelector('input[name="pay"]:checked').value;
  const notes = $('cNotes').value.trim();
  const errs = [];
  if(name.length < 2) errs.push('Enter the name for the order.');
  if(!/^(09\d{9}|\+639\d{9})$/.test(phone)) errs.push('Enter a valid mobile number, like 09171234567.');
  if(address.length < 10) errs.push('Enter your full delivery address (at least 10 characters).');
  if(!state.cart.length) errs.push('Your cart is empty. Add a pizza first.');
  if(errs.length){ showMsg('checkoutMsg', 'error', 'Fix the following to place your order:', errs); window.scrollTo(0, 0); return; }

  const subtotal = cartSubtotal();
  const {data, error} = await supabaseClient.from('orders').insert({
    user_id: state.user.id,
    items: state.cart.map(l => ({name:menuById(l.pizzaId).name, desc:lineDescription(l), qty:l.qty, total:lineTotal(l)})),
    subtotal,
    delivery_fee: DELIVERY_FEE,
    total: subtotal + DELIVERY_FEE,
    customer_name: name,
    phone,
    address,
    notes,
    payment: PAYMENTS[pay]
  }).select('*').single();
  if(error){
    showMsg('checkoutMsg', 'error', 'Your order could not be saved. Please try again.');
    console.error('Order save failed:', error);
    return;
  }
  const order = mapOrder(data);
  state.orders.unshift(order);
  state.cart = []; await saveCart();
  state.lastOrderId = order.id;
  $('checkoutForm').reset(); $('cName').value = '';
  go('confirm'); renderConfirm(order);
});

// ======================= Screen: Confirmation =======================
function itemsHTML(order){
  return order.items.map(i => `<div class="row"><span>${i.qty} × ${esc(i.name)}<br><small class="muted">${esc(i.desc)}</small></span><span>${peso(i.total)}</span></div>`).join('');
}
function renderConfirm(order){
  $('confirmBody').innerHTML = `
    <div class="check" aria-hidden="true">✓</div>
    <h1>Order placed</h1>
    <div class="order-no">${esc(order.number)}</div>
    <p class="muted">Estimated delivery in 30 to 45 minutes.</p>
    <div class="summary">${itemsHTML(order)}
      <div class="totals"><div><span>Delivery fee</span><span>${peso(order.fee)}</span></div>
      <div class="grand"><span>Total (${esc(order.payment)})</span><span>${peso(order.total)}</span></div></div>
      <p class="muted" style="margin-top:10px">Deliver to ${esc(order.name)}, ${esc(order.address)}<br>Rider will call ${esc(order.phone)}</p>
    </div>
    <div class="actions">
      <button type="button" class="btn" data-nav="orders">View my orders</button>
      <button type="button" class="btn primary" data-nav="menu">Order more pizza</button>
    </div>`;
}

// ======================= Screen: My orders =======================
function orderStatus(o){
  const mins = (Date.now() - o.placedAt) / 60000;
  if(mins < 2)  return ['Order received', ''];
  if(mins < 15) return ['Baking', 'prep'];
  if(mins < 30) return ['Out for delivery', 'way'];
  return ['Delivered', ''];
}
function renderOrders(){
  const mine = state.orders.filter(o => o.userId === state.user.id).sort((a, b) => b.placedAt - a.placedAt);
  if(!mine.length){
    $('ordersBody').innerHTML = `<div class="panel empty"><h2>No orders yet</h2>
      <p>Your past orders will show up here.</p>
      <button class="btn primary" type="button" data-nav="menu">Order a pizza</button></div>`;
    return;
  }
  $('ordersBody').innerHTML = mine.map(o => {
    const [label, cls] = orderStatus(o);
    return `<article class="panel order">
      <div class="order-head"><div><strong>${esc(o.number)}</strong>
        <div class="muted">${new Date(o.placedAt).toLocaleString()}</div></div>
        <span class="status ${cls}">${label}</span></div>
      <ul>${o.items.map(i => `<li>${i.qty} × ${esc(i.name)} <span class="muted">(${esc(i.desc)})</span></li>`).join('')}</ul>
      <div class="muted">${esc(o.payment)} · Total <strong>${peso(o.total)}</strong></div>
    </article>`;
  }).join('');
}

// ======================= Screen: Admin =======================
function renderAdmin(){
  const orders = [...state.orders].sort((a, b) => b.placedAt - a.placedAt);
  const revenue = orders.reduce((a, o) => a + o.total, 0);
  const customers = state.users.filter(u => u.id !== state.user.id);
  $('adminStats').innerHTML = `
    <div class="stat"><b>${orders.length}</b><span>Orders placed</span></div>
    <div class="stat"><b>${peso(revenue)}</b><span>Total sales</span></div>
    <div class="stat"><b>${customers.length}</b><span>Registered customers</span></div>`;
  $('adminOrders').innerHTML = orders.length ? orders.map(o => {
    const [label, cls] = orderStatus(o);
    return `<article class="panel order">
      <div class="order-head"><div><strong>${esc(o.number)}</strong>
        <div class="muted">${new Date(o.placedAt).toLocaleString()} · ${esc(o.name)} · ${esc(o.phone)}</div></div>
        <span class="status ${cls}">${label}</span></div>
      <ul>${o.items.map(i => `<li>${i.qty} × ${esc(i.name)} <span class="muted">(${esc(i.desc)})</span></li>`).join('')}</ul>
      <div class="muted">${esc(o.address)}${o.notes ? ' · Note: ' + esc(o.notes) : ''}</div>
      <div class="muted">${esc(o.payment)} · Total <strong>${peso(o.total)}</strong></div>
    </article>`;
  }).join('') : '<div class="panel empty"><p>No orders have been placed yet.</p></div>';
  $('adminUsers').innerHTML = state.users.map(u => `<div class="urow">
    <span>${esc(u.full_name)}</span>
    <span class="muted">${esc(u.email)} · joined ${new Date(u.created_at).toLocaleDateString()}</span></div>`).join('');
}

// ======================= Screen: Profile =======================
function renderProfile(){
  const u = state.user, n = state.orders.filter(o => o.userId === u.id).length;
  $('profileInfo').innerHTML = `
    <dt>Name</dt><dd>${esc(u.name)}</dd>
    <dt>Email</dt><dd>${esc(u.email)}</dd>
    <dt>Account type</dt><dd>${u.role === 'admin' ? 'Administrator' : 'Customer'}</dd>
    <dt>Member since</dt><dd>${new Date(u.createdAt).toLocaleDateString()}</dd>
    <dt>Orders placed</dt><dd>${n}</dd>`;
}

// ======================= Accounts: Supabase Auth =======================
function showMsg(targetId, type, text, list){
  $(targetId).innerHTML = `<div class="msg ${type}">${esc(text)}${list && list.length ? '<ul>' + list.map(x => `<li>${esc(x)}</li>`).join('') + '</ul>' : ''}</div>`;
}
function authTab(which){
  const login = which === 'login';
  $('loginForm').hidden = !login; $('regForm').hidden = login;
  $('tabLogin').setAttribute('aria-selected', login); $('tabRegister').setAttribute('aria-selected', !login);
  $('authMsg').innerHTML = '';
}
$('tabLogin').onclick = () => authTab('login');
$('tabRegister').onclick = () => authTab('register');

$('regForm').addEventListener('submit', async e => {
  e.preventDefault();
  const name = $('rName').value.trim().replace(/\s+/g, ' ');
  const email = $('rEmail').value.trim().toLowerCase();
  const pass = $('rPass').value, pass2 = $('rPass2').value;
  const errs = [];

  if(!name) errs.push('Enter your full name.');
  else if(name.length < 2) errs.push('Full name must be at least 2 characters.');
  if(!email) errs.push('Enter your email address.');
  else if(!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) errs.push('Enter a valid email address, like name@example.com.');
  if(!pass) errs.push('Enter a password.');
  else{
    if(pass.length < 8) errs.push('Password must be at least 8 characters.');
    if(!/[A-Z]/.test(pass)) errs.push('Password needs an uppercase letter.');
    if(!/[a-z]/.test(pass)) errs.push('Password needs a lowercase letter.');
    if(!/[0-9]/.test(pass)) errs.push('Password needs a number.');
  }
  if(pass && pass !== pass2) errs.push('Passwords do not match.');
  if(errs.length){ showMsg('authMsg', 'error', 'Fix the following to create your account:', errs); return; }

  const client = await getSupabaseOrShowError();
  if(!client) return;
  const {data, error} = await client.auth.signUp({
    email,
    password:pass,
    options:{data:{full_name:name}}
  });
  if(error){
    console.error('Account registration failed:', error);
    showMsg('authMsg', 'error', error.message);
    return;
  }
  $('regForm').reset();
  if(data.session){
    try{ await enterApp(data.session.user); }
    catch(err){
      console.error('Could not load the new account:', err);
      showMsg('authMsg', 'error', 'Your account was created, but its profile could not be loaded. Please log in again.');
    }
    return;
  }
  authTab('login'); $('lEmail').value = email;
  showMsg('authMsg', 'success', 'Account created. Check your email to confirm it, then log in.');
});

$('loginForm').addEventListener('submit', async e => {
  e.preventDefault();
  const email = $('lEmail').value.trim().toLowerCase(), pass = $('lPass').value;
  if(!email || !pass){ showMsg('authMsg', 'error', 'Enter your email and password.'); return; }
  const client = await getSupabaseOrShowError();
  if(!client) return;
  const {data, error} = await client.auth.signInWithPassword({email, password:pass});
  if(error){
    showMsg('authMsg', 'error', error.message);
    return;
  }
  $('loginForm').reset();
  try{ await enterApp(data.user); }
  catch(err){
    console.error('Could not load the signed-in account:', err);
    showMsg('authMsg', 'error', 'Could not load your account data. Check the Supabase schema setup and try again.');
  }
});

$('btnLogout').onclick = async () => {
  const {error} = await supabaseClient.auth.signOut();
  if(error){
    console.error('Logout failed:', error);
    toast('Could not log out. Please try again.');
    return;
  }
  state.user = null; state.cart = [];
  $('app').hidden = true; $('authView').hidden = false;
  authTab('login'); showMsg('authMsg', 'success', 'You have logged out.');
};

async function enterApp(u){
  const {data:profile, error:profileError} = await supabaseClient
    .from('profiles').select('id,email,full_name,created_at').eq('id', u.id).single();
  if(profileError) throw profileError;
  const {data:isAdmin, error:adminError} = await supabaseClient.rpc('is_admin');
  if(adminError) throw adminError;
  state.user = {
    id:profile.id,
    name:profile.full_name,
    email:profile.email,
    createdAt:profile.created_at,
    role:isAdmin ? 'admin' : 'customer'
  };
  state.cart = loadCart(profile.id);
  await loadOrders();
  if(isAdmin){
    const {data:users, error:usersError} = await supabaseClient
      .from('profiles').select('id,email,full_name,created_at').order('created_at');
    if(usersError) throw usersError;
    state.users = users;
  }else{
    state.users = [];
  }
  $('authView').hidden = true; $('app').hidden = false;
  $('navAdmin').hidden = !isAdmin;
  renderCartCount(); go('menu');
}

// ======================= Start =======================
(async function init(){
  $('authView').hidden = false;
  try{
    await initializeSupabase();
  }catch(error){
    authTab('login');
    console.error('Supabase initialization failed:', error);
    showMsg('authMsg', 'error', error.message);
    return;
  }
  const {data, error} = await supabaseClient.auth.getSession();
  if(error){
    authTab('login');
    showMsg('authMsg', 'error', 'Could not reach Supabase. Check your connection and reload.');
    console.error('Supabase session check failed:', error);
    return;
  }
  if(data.session){
    try{ await enterApp(data.session.user); }
    catch(err){
      console.error('Could not restore the signed-in account:', err);
      showMsg('authMsg', 'error', 'Could not load your account data. Check the Supabase schema setup and log in again.');
    }
  }else{
    authTab('login');
  }
})();
