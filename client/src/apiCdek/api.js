const API = import.meta.env.VITE_API_URL || 'http://localhost:4000'

// Функция для получения user ID
function uid() {
  const k = 'mini_uid'
  let v = localStorage.getItem(k)
  if (!v) { v = Math.random().toString(36).slice(2); localStorage.setItem(k, v) }
  return v
}

// Общая функция для выполнения запросов с аутентификацией
const fetchWithAuth = async (url, options = {}) => {
  const response = await fetch(`${API}${url}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      'x-user-id': uid(),
      ...options.headers,
    },
  })
  return response.json()
}

// Базовые функции для корзины и товаров
export const getProducts = async () => {
  const response = await fetch(`${API}/api/products`)
  return response.json()
}

export const getCart = async () => {
  return fetchWithAuth('/api/cart')
}

export const addToCart = async (productId, quantity = 1) => {
  return fetchWithAuth('/api/cart', {
    method: 'POST',
    body: JSON.stringify({ productId, qty: quantity })
  })
}

export const removeFromCart = async (productId) => {
  return fetchWithAuth(`/api/cart/${productId}`, {
    method: 'DELETE'
  })
}

// Функции для доставки CDEK
export const calculateCdekDelivery = async (city, products) => {
  const response = await fetch(`${API}/api/shipping/cdek/calculate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ city, products })
  })
  return response.json()
}

// Функция для получения списка ПВЗ в городе
export const getCdekPvzList = async (city) => {
  const response = await fetch(`${API}/api/shipping/cdek/pvz-list`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ city })
  });
  
  if (!response.ok) {
    throw new Error('Ошибка при получении списка ПВЗ');
  }
  
  return response.json();
}

// Функция для расчета доставки до конкретного ПВЗ
// Функция для расчета доставки до конкретного ПВЗ
export const calculateCdekToPvz = async (pvzCode, cityCode, products) => {
  const response = await fetch(`${API}/api/shipping/cdek/calculate-to-pvz`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ 
      pvzCode,
      cityCode, // добавляем cityCode
      products: products.map(item => ({
        ...item,
        weight: 500
      }))
    })
  });
  
  if (!response.ok) {
    throw new Error('Ошибка расчета доставки до ПВЗ');
  }
  
  return response.json();
};

// Функции для заказов
export const createOrderWithDelivery = async (orderData) => {
  // Вычисляем суммы на клиенте для совместимости
  const cartItems = orderData.cartItems || []
  const cart_amount = cartItems.reduce((sum, item) => sum + (item.price || 0) * (item.qty || 1), 0)
  const discount_percent = orderData.promoCode === 'SKIDKA' ? 10 : 0
  const discount_amount = Math.round(cart_amount * discount_percent / 100)
  const delivery_amount = orderData.deliveryCost || 0
  const final_amount = Math.max(cart_amount - discount_amount + delivery_amount, 0)

  return fetchWithAuth('/api/orders/create', {
    method: 'POST',
    body: JSON.stringify({
      customerName: orderData.customerName,
      customerPhone: orderData.customerPhone,
      deliveryAddress: orderData.deliveryAddress,
      promoCode: orderData.promoCode,
      deliveryOption: orderData.deliveryOption,
      deliveryCost: orderData.deliveryCost,
      pvzCode: orderData.pvzCode,
      pvzName: orderData.pvzName,
      cartItems: orderData.cartItems,
     
      cart_amount,
      discount_amount,
      delivery_amount,
      final_amount
    })
  })
}

export const createPaymentForOrder = async (orderId, paymentData) => {
  return fetchWithAuth(`/api/orders/${orderId}/payment`, {
    method: 'POST',
    body: JSON.stringify(paymentData)
  })
}

// Альтернативная функция для совместимости со старым API
export const createOrderBasic = async (orderData) => {
  return fetchWithAuth('/api/orders', {
    method: 'POST',
    body: JSON.stringify(orderData)
  })
}

export const createYooKassaPayment = async (orderId, returnUrl) => {
  return fetchWithAuth(`/api/orders/${orderId}/pay`, {
    method: 'POST',
    body: JSON.stringify({ returnUrl })
  })
}

// Функции для админки и промокодов
export const saveProducts = async (items) => {
  try {
    const response = await fetch(`${API}/api/admin/products`, {
      method: 'PUT',
      headers: { 
        'Content-Type': 'application/json', 
        'x-admin-key': (import.meta.env.VITE_ADMIN_KEY || 'dev123') 
      },
      body: JSON.stringify({ items })
    })
    if (!response.ok) throw new Error('save failed')
    return response.json()
  } catch(e) {
    return { ok: true, local: true }
  }
}

// Promo config
const PROMO_CFG_KEY = 'mini_promo_cfg_v1'
export const getPromoConfig = () => {
  try {
    const raw = localStorage.getItem(PROMO_CFG_KEY)
    if (raw) return JSON.parse(raw)
  } catch(e) {}
  return { code: 'SKIDKA', percent: 10 }
}

export const savePromoConfig = (cfg = { code: '', percent: 0 }) => {
  try { 
    localStorage.setItem(PROMO_CFG_KEY, JSON.stringify({ 
      code: (cfg.code||'').toUpperCase(), 
      percent: Number(cfg.percent)||0 
    })) 
  } catch(e) {}
  return Promise.resolve({ ok: true })
}

// Дополнительные функции для заказов
export const getUserOrders = async () => {
  return fetchWithAuth('/api/orders')
}

export const getOrder = async (orderId) => {
  return fetchWithAuth(`/api/orders/${orderId}`)
}

export const getOrderStatus = async (orderId) => {
  return fetchWithAuth(`/api/orders/${orderId}/status`)
}