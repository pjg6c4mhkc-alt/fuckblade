import React, { useState, useEffect } from 'react';

export default function CartWithDelivery({ cartItems, userId, onCheckout }) {
  const [city, setCity] = useState('');
  const [deliveryOptions, setDeliveryOptions] = useState([]);
  const [selectedDelivery, setSelectedDelivery] = useState(null);
  const [loading, setLoading] = useState(false);
  
  // Расчет суммы товаров
  const cartTotal = cartItems.reduce((sum, item) => sum + item.price * item.qty, 0);
  
  // Расчет итоговой суммы с доставкой
  const deliveryCost = selectedDelivery ? selectedDelivery.delivery_sum / 100 : 0;
  const finalTotal = cartTotal + deliveryCost;

  // Расчет доставки при изменении города
  const calculateDelivery = async () => {
    if (!city.trim()) return;
    
    setLoading(true);
    try {
      const response = await fetch('/api/shipping/cdek/calculate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-user-id': userId
        },
        body: JSON.stringify({
          city: city,
          products: cartItems.map(item => ({
            ...item,
            weight: 500 // вес в граммах
          }))
        })
      });
      
      const data = await response.json();
      setDeliveryOptions(data.delivery_options || []);
      
      // Автовыбор первого варианта
      if (data.delivery_options && data.delivery_options.length > 0) {
        setSelectedDelivery(data.delivery_options[0]);
      }
    } catch (error) {
      console.error('Ошибка расчета доставки:', error);
    } finally {
      setLoading(false);
    }
  };

  // Создание заказа
  const handleCreateOrder = async () => {
    if (!selectedDelivery) {
      alert('Выберите способ доставки');
      return;
    }

    try {
      const orderData = {
        customerName: 'Имя покупателя', // получить из формы
        customerPhone: '+79999999999', // получить из формы
        deliveryAddress: city, // или полный адрес
        promoCode: '', // если есть
        deliveryOption: selectedDelivery,
        deliveryCost: selectedDelivery.delivery_sum
      };

      const response = await fetch('/api/orders/create', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-user-id': userId
        },
        body: JSON.stringify(orderData)
      });

      const data = await response.json();
      
      if (data.order) {
        // Перенаправление на оплату
        const paymentResponse = await fetch(`/api/orders/${data.order.id}/payment`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-user-id': userId
          },
          body: JSON.stringify({
            returnUrl: window.location.origin + '/success'
          })
        });

        const paymentData = await paymentResponse.json();
        if (paymentData.confirmation_url) {
          window.location.href = paymentData.confirmation_url;
        }
      }
    } catch (error) {
      console.error('Ошибка создания заказа:', error);
    }
  };

  return (
    <div className="cart-container">
      <h2>Корзина</h2>
      
      {/* Список товаров */}
      <div className="cart-items">
        {cartItems.map(item => (
          <div key={item.productId} className="cart-item">
            <span>{item.title}</span>
            <span>{item.qty} × {item.price} ₽</span>
          </div>
        ))}
      </div>

      {/* Блок доставки */}
      <div className="delivery-section">
        <h3>Доставка CDEK</h3>
        
        <div className="city-input">
          <input
            type="text"
            placeholder="Введите город доставки"
            value={city}
            onChange={(e) => setCity(e.target.value)}
          />
          <button onClick={calculateDelivery} disabled={loading}>
            {loading ? 'Расчет...' : 'Рассчитать'}
          </button>
        </div>

        {deliveryOptions.length > 0 && (
          <div className="delivery-options">
            <h4>Варианты доставки:</h4>
            {deliveryOptions.map(option => (
              <div 
                key={option.tariff_code} 
                className={`delivery-option ${selectedDelivery?.tariff_code === option.tariff_code ? 'selected' : ''}`}
                onClick={() => setSelectedDelivery(option)}
              >
                <div className="option-name">{option.tariff_name}</div>
                <div className="option-price">{option.delivery_sum / 100} ₽</div>
                <div className="option-time">
                  {option.period_min}-{option.period_max} дн.
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Итоги */}
      <div className="cart-totals">
        <div className="total-row">
          <span>Товары:</span>
          <span>{cartTotal} ₽</span>
        </div>
        <div className="total-row">
          <span>Доставка:</span>
          <span>{deliveryCost} ₽</span>
        </div>
        <div className="total-row final">
          <span>Итого:</span>
          <span>{finalTotal} ₽</span>
        </div>
        
        <button 
          className="checkout-button"
          onClick={handleCreateOrder}
          disabled={!selectedDelivery}
        >
          Перейти к оплате
        </button>
      </div>
    </div>
  );
}