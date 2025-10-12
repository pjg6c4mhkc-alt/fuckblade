import sqlite3 from 'sqlite3'
import path from 'path'
import fs from 'fs'

const DB_DIR = path.resolve(process.cwd(), 'server')
const DB_FILE = path.resolve(DB_DIR, 'data.sqlite')

if (!fs.existsSync(DB_DIR)) fs.mkdirSync(DB_DIR, { recursive: true })

sqlite3.verbose()
export const db = new sqlite3.Database(DB_FILE)

export function initSchema() {
  return Promise.all([
    run(`CREATE TABLE IF NOT EXISTS products (
      id INTEGER PRIMARY KEY,
      sku TEXT,
      title TEXT,
      brand TEXT,
      price INTEGER,
      oldPrice INTEGER,
      volume TEXT,
      country TEXT,
      badges TEXT,
      category TEXT,
      image TEXT
    )`),
    run(`CREATE TABLE IF NOT EXISTS orders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'CREATED',
      cart_amount INTEGER NOT NULL,
      discount_amount INTEGER DEFAULT 0,
      delivery_amount INTEGER DEFAULT 0,
      final_amount INTEGER NOT NULL,
      items TEXT NOT NULL,
      delivery_address TEXT,
      customer_name TEXT,
      customer_phone TEXT,
      yookassa_payment_id TEXT,
      promo_code TEXT,
      delivery_option TEXT,
      cdek_order_id TEXT,
      cdek_order_number TEXT,
      tariff_code INTEGER,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )`)
  ])
}

export function all(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.all(sql, params, (err, rows) => err ? reject(err) : resolve(rows))
  })
}

export function get(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.get(sql, params, (err, row) => err ? reject(err) : resolve(row))
  })
}

export function run(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.run(sql, params, function(err) { err ? reject(err) : resolve(this) })
  })
}

export async function seedIfEmpty(defaultItems) {
  await initSchema()
  const row = await get('SELECT COUNT(1) AS c FROM products')
  if (row && row.c > 0) return
  const insert = `INSERT INTO products (id, sku, title, brand, price, oldPrice, volume, country, badges, category, image)
                  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  for (const p of defaultItems) {
    await run(insert, [p.id, p.sku, p.title, p.brand, p.price, p.oldPrice||0, p.volume||'', p.country||'', JSON.stringify(p.badges||[]), p.category||'', p.image||''])
  }
}

export async function getProducts() {
  const rows = await all('SELECT * FROM products ORDER BY id DESC')
  return rows.map(r => ({ ...r, badges: safeParse(r.badges) }))
}

export async function replaceAllProducts(items) {
  await run('DELETE FROM products')
  const insert = `INSERT INTO products (id, sku, title, brand, price, oldPrice, volume, country, badges, category, image)
                  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  for (const p of items) {
    await run(insert, [p.id, p.sku, p.title, p.brand, p.price, p.oldPrice||0, p.volume||'', p.country||'', JSON.stringify(p.badges||[]), p.category||'', p.image||''])
  }
}

export async function upsertProduct(p) {
  const exists = await get('SELECT id FROM products WHERE id = ?', [p.id])
  if (exists) return updateProduct(p.id, p)
  const insert = `INSERT INTO products (id, sku, title, brand, price, oldPrice, volume, country, badges, category, image)
                  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  await run(insert, [p.id, p.sku, p.title, p.brand, p.price, p.oldPrice||0, p.volume||'', p.country||'', JSON.stringify(p.badges||[]), p.category||'', p.image||''])
}

export async function createProduct(p) {
  const row = await get('SELECT MAX(id) AS m FROM products')
  const id = (row?.m || 0) + 1
  const insert = `INSERT INTO products (id, sku, title, brand, price, oldPrice, volume, country, badges, category, image)
                  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  await run(insert, [id, p.sku || `NEW-${String(id).padStart(4,'0')}`, p.title || 'Новый товар', p.brand || 'Brand', Number(p.price||0), Number(p.oldPrice||0), p.volume||'', p.country||'', JSON.stringify(p.badges||[]), p.category||'', p.image||''])
  return { id, ...p }
}

export async function updateProduct(id, p) {
  const current = await get('SELECT * FROM products WHERE id = ?', [id])
  if (!current) throw new Error('Not found')
  const next = { ...current, ...p, id }
  await run(`UPDATE products SET sku=?, title=?, brand=?, price=?, oldPrice=?, volume=?, country=?, badges=?, category=?, image=? WHERE id=?`,
    [next.sku, next.title, next.brand, Number(next.price||0), Number(next.oldPrice||0), next.volume||'', next.country||'', JSON.stringify(next.badges||safeParse(next.badges)||[]), next.category||'', next.image||'', id])
  return next
}

export async function deleteProduct(id) {
  await run('DELETE FROM products WHERE id = ?', [id])
}

function safeParse(v) {
  try { return JSON.parse(v || '[]') } catch(e) { return [] }
}

// === ORDERS ===

export async function createOrder(orderData) {
  const {
    userId,
    cartAmount, // меняем cart_amount на cartAmount
    discountAmount = 0, // и другие поля тоже в camelCase
    deliveryAmount = 0,
    finalAmount,
    items,
    deliveryAddress,
    customerName,
    customerPhone,
    promoCode,
    deliveryOption = null
  } = orderData

  const insert = `INSERT INTO orders 
    (user_id, status, cart_amount, discount_amount, delivery_amount, final_amount, items, delivery_address, customer_name, customer_phone, promo_code, delivery_option)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  
  const result = await run(insert, [
    userId,
    'CREATED',
    cartAmount, // передаем значение из cartAmount в cart_amount
    discountAmount,
    deliveryAmount,
    finalAmount,
    JSON.stringify(items),
    deliveryAddress,
    customerName,
    customerPhone,
    promoCode,
    deliveryOption ? JSON.stringify(deliveryOption) : null
  ])
  
  return await getOrder(result.lastID)
}

export async function getOrder(orderId) {
  const order = await get('SELECT * FROM orders WHERE id = ?', [orderId])
  if (!order) return null
  
  return {
    id: order.id,
    user_id: order.user_id,
    status: order.status,
    cart_amount: order.cart_amount,
    discount_amount: order.discount_amount,
    delivery_amount: order.delivery_amount,
    final_amount: order.final_amount,
    items: safeParse(order.items),
    delivery_address: order.delivery_address,
    customer_name: order.customer_name,
    customer_phone: order.customer_phone,
    yookassa_payment_id: order.yookassa_payment_id,
    promo_code: order.promo_code,
    delivery_option: order.delivery_option ? JSON.parse(order.delivery_option) : null,
    cdek_order_id: order.cdek_order_id,
    cdek_order_number: order.cdek_order_number,
    tariff_code: order.tariff_code,
    created_at: order.created_at,
    updated_at: order.updated_at
  }
}

export async function updateOrderStatus(orderId, status, additionalData = {}) {
  const updates = ['status = ?', 'updated_at = CURRENT_TIMESTAMP']
  const params = [status]
  
  if (additionalData.yookassaPaymentId) {
    updates.push('yookassa_payment_id = ?')
    params.push(additionalData.yookassaPaymentId)
  }
  
  if (additionalData.cdekOrderId) {
    updates.push('cdek_order_id = ?')
    params.push(additionalData.cdekOrderId)
  }
  
  if (additionalData.cdekOrderNumber) {
    updates.push('cdek_order_number = ?')
    params.push(additionalData.cdekOrderNumber)
  }
  
  if (additionalData.deliveryCost !== undefined) {
    updates.push('delivery_amount = ?')
    params.push(additionalData.deliveryCost)
  }
  
  if (additionalData.tariffCode) {
    updates.push('tariff_code = ?')
    params.push(additionalData.tariffCode)
  }
  
  params.push(orderId)
  
  await run(`UPDATE orders SET ${updates.join(', ')} WHERE id = ?`, params)
  return await getOrder(orderId)
}

export async function getUserOrders(userId) {
  const orders = await all('SELECT * FROM orders WHERE user_id = ? ORDER BY created_at DESC', [userId])
  return orders.map(order => ({
    ...order,
    items: safeParse(order.items),
    delivery_option: order.delivery_option ? JSON.parse(order.delivery_option) : null
  }))
} 