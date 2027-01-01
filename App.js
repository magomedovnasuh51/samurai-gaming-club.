import React, { useEffect, useMemo, useState, useRef } from 'react';
import {
  SafeAreaView, View, Text, TextInput, TouchableOpacity, ActivityIndicator,
  Alert, StyleSheet, ScrollView, KeyboardAvoidingView, Platform, RefreshControl, Linking
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import * as WebBrowser from 'expo-web-browser';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import Constants from 'expo-constants';
import { supabase } from './src/supabase';

const GOLD = '#D6AE55';
WebBrowser.maybeCompleteAuthSession();
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});
const TYPES = [
  { title: 'STANDARD', ids: Array.from({ length: 12 }, (_, i) => `STANDARD ${String(i + 1).padStart(2, '0')}`) },
  { title: 'VIP', ids: Array.from({ length: 16 }, (_, i) => `VIP ${String(i + 1).padStart(2, '0')}`) },
  { title: 'BOOTCAMP', ids: Array.from({ length: 5 }, (_, i) => `BOOTCAMP ${String(i + 1).padStart(2, '0')}`) },
  { title: 'DUO', ids: ['DUO 01-A', 'DUO 01-B', 'DUO 02-A', 'DUO 02-B'] },
];
const FOOD_STATUS = {
  new: 'Новый', accepted: 'Принят', preparing: 'Готовится',
  ready: 'Готов', completed: 'Выдан', cancelled: 'Отменён'
};

function GoldButton({ title, onPress, disabled, secondary, compact }) {
  return (
    <TouchableOpacity onPress={onPress} disabled={disabled}
      style={[styles.button, secondary && styles.secondaryButton, disabled && styles.buttonDisabled, compact && styles.compactButton]}>
      <Text style={[styles.buttonText, secondary && styles.secondaryButtonText]}>{title}</Text>
    </TouchableOpacity>
  );
}

function Brand() {
  return <>
    <Text style={styles.eyebrow}>24/7 GAMING EXPERIENCE</Text>
    <Text style={styles.logo}>SAMURAI</Text>
    <Text style={styles.sublogo}>GAMING CLUB</Text>
    <View style={styles.rule}/>
  </>;
}

export default function App() {
  const [session, setSession] = useState(null);
  const [profile, setProfile] = useState(null);
  const [authBusy, setAuthBusy] = useState(false);
  const [screen, setScreen] = useState('booking');
  const [category, setCategory] = useState('STANDARD');
  const [selected, setSelected] = useState(null);
  const [availability, setAvailability] = useState({});
  const [myBookings, setMyBookings] = useState([]);
  const [adminBookings, setAdminBookings] = useState([]);
  const [menu, setMenu] = useState([]);
  const [cart, setCart] = useState({});
  const [foodOrders, setFoodOrders] = useState([]);
  const [adminFoodOrders, setAdminFoodOrders] = useState([]);
  const [note, setNote] = useState('');
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const knownBookingStates = useRef({});
  const knownFoodOrderIds = useRef({});
  const adminFeedPrimed = useRef(false);

  const active = useMemo(() => TYPES.find(x => x.title === category), [category]);
  const isAdmin = profile?.role === 'admin';
  const cartItems = useMemo(() => menu.filter(x => cart[x.id] > 0).map(x => ({ ...x, quantity: cart[x.id] })), [menu, cart]);
  const cartTotal = useMemo(() => cartItems.reduce((sum, x) => sum + x.price_rub * x.quantity, 0), [cartItems]);

  useEffect(() => {
    if (!supabase) return;
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data: listener } = supabase.auth.onAuthStateChange((_event, next) => setSession(next));
    return () => listener.subscription.unsubscribe();
  }, []);

  useEffect(() => { if (session?.user) loadProfile(); else setProfile(null); }, [session]);
  useEffect(() => { loadAvailability(); loadMenu(); }, []);
  useEffect(() => {
    if (session?.user) {
      loadMyBookings();
      loadFoodOrders();
    }
  }, [session]);
  useEffect(() => {
    if (isAdmin) {
      loadAdminBookings();
      loadAdminFoodOrders();
    }
  }, [isAdmin]);
  useEffect(() => {
    if (!isAdmin || screen !== 'admin') return undefined;
    const timer = setInterval(() => {
      loadAdminBookings();
      loadAdminFoodOrders();
    }, 15000);
    return () => clearInterval(timer);
  }, [isAdmin, screen]);

  async function loadProfile() {
    const { data: authData } = await supabase.auth.getUser();
    const userId = authData?.user?.id;
    if (!userId) return;
    const { data, error } = await supabase.from('profiles').select('phone, role').eq('id', userId).maybeSingle();
    if (error) console.warn('Profile:', error.message);
    setProfile(data || { role: 'customer' });
  }

  async function loadAvailability() {
    if (!supabase) return;
    const { data, error } = await supabase.from('pcs').select('display_name,status');
    if (!error && data) setAvailability(Object.fromEntries(data.map(pc => [pc.display_name, pc.status])));
  }

  async function loadMenu() {
    if (!supabase) return;
    const { data, error } = await supabase.from('menu_items').select('id,name,price_rub,category,is_available').eq('is_available', true).order('sort_order');
    if (error) console.warn('Menu:', error.message);
    else setMenu(data || []);
  }

  async function loadMyBookings() {
    const { data, error } = await supabase.from('bookings')
      .select('id,pc_display_name,status,created_at,hold_expires_at')
      .order('created_at', { ascending: false }).limit(30);
    if (!error) setMyBookings(data || []);
  }

  async function loadFoodOrders() {
    const { data, error } = await supabase.from('food_orders')
      .select('id,status,total_rub,created_at,customer_note,food_order_items(item_name,unit_price_rub,quantity,line_total_rub)')
      .order('created_at', { ascending: false }).limit(30);
    if (!error) setFoodOrders(data || []);
  }

  async function loadAdminBookings() {
    const { data, error } = await supabase.from('bookings')
      .select('id,pc_display_name,status,created_at,hold_expires_at,user_id')
      .in('status', ['pending','confirmed','arrived']).order('created_at');
    if (error) Alert.alert('Панель администратора', error.message);
    else {
      const rows = data || [];
      if (isAdmin && screen === 'admin') {
        if (adminFeedPrimed.current) {
          rows.forEach(row => {
            const previous = knownBookingStates.current[row.id];
            if (previous && previous !== 'arrived' && row.status === 'arrived') {
              Alert.alert('Клиент прибыл', `${row.pc_display_name}: клиент нажал «Я НА МЕСТЕ!».`);
            }
            if (!previous && row.status === 'pending') {
              Alert.alert('Новая бронь', `Поступила заявка на ${row.pc_display_name}.`);
            }
          });
        }
        knownBookingStates.current = Object.fromEntries(rows.map(row => [row.id, row.status]));
      }
      setAdminBookings(rows);
    }
  }

  async function loadAdminFoodOrders() {
    const { data, error } = await supabase.from('food_orders')
      .select('id,user_id,status,total_rub,created_at,customer_note,food_order_items(item_name,unit_price_rub,quantity,line_total_rub)')
      .in('status', ['new','accepted','preparing','ready']).order('created_at');
    if (error) console.warn('Admin food orders:', error.message);
    else {
      const rows = data || [];
      if (isAdmin && screen === 'admin' && adminFeedPrimed.current) {
        rows.forEach(row => {
          if (!knownFoodOrderIds.current[row.id] && row.status === 'new') {
            Alert.alert('Новый заказ еды', `Получен заказ на ${row.total_rub} ₽.`);
          }
        });
      }
      knownFoodOrderIds.current = Object.fromEntries(rows.map(row => [row.id, true]));
      adminFeedPrimed.current = true;
      setAdminFoodOrders(rows);
    }
  }

  async function registerAdminPush() {
    try {
      if (!Device.isDevice) return;
      if (Platform.OS === 'android') {
        await Notifications.setNotificationChannelAsync('default', {
          name: 'Уведомления клуба',
          importance: Notifications.AndroidImportance.MAX,
          vibrationPattern: [0, 250, 250, 250],
          lightColor: '#D6AE55',
        });
      }
      const projectId = Constants.easConfig?.projectId || Constants.expoConfig?.extra?.eas?.projectId;
      if (!projectId) {
        console.warn('EAS project ID is not configured; push token registration skipped.');
        return;
      }
      let permission = await Notifications.getPermissionsAsync();
      if (permission.status !== 'granted') permission = await Notifications.requestPermissionsAsync();
      if (permission.status !== 'granted') return;
      const token = (await Notifications.getExpoPushTokenAsync({ projectId })).data;
      const { error } = await supabase.from('admin_push_tokens').upsert({
        user_id: session.user.id,
        expo_push_token: token,
        device_os: Platform.OS,
      }, { onConflict: 'expo_push_token' });
      if (error) console.warn('Push token save:', error.message);
    } catch (error) {
      console.warn('Push registration:', error?.message || error);
    }
  }

  async function notifyAdmins(event, recordId, title, body) {
    const { error } = await supabase.functions.invoke('notify-admins', {
      body: { event, record_id: recordId, title, body },
    });
    if (error) console.warn('Admin push:', error.message);
  }

  async function signInWithTelegram() {
    if (!supabase) return Alert.alert('Нужна настройка', 'Supabase ещё не подключён.');
    setAuthBusy(true);
    try {
      const redirectTo = 'samurai://auth/callback';
      const { data, error } = await supabase.auth.signInWithOAuth({
        provider: 'custom:telegram',
        options: { redirectTo, skipBrowserRedirect: true },
      });
      if (error) throw error;
      if (!data?.url) throw new Error('Supabase не вернул ссылку авторизации.');
      let deepLinkUrl = null;
      let resolveDeepLink;
      const deepLinkPromise = new Promise(resolve => { resolveDeepLink = resolve; });
      const linkingSubscription = Linking.addEventListener('url', ({ url }) => {
        if (url && url.startsWith(redirectTo)) {
          deepLinkUrl = url;
          resolveDeepLink(url);
        }
      });

      let result;
      try {
        result = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);
        if (result.type === 'cancel') {
          throw new Error('Окно авторизации было закрыто до завершения входа. Попробуй ещё раз.');
        }
        let returnedUrl = result.type === 'success' && result.url ? result.url : deepLinkUrl;
        // Android may relaunch the activity with the deep link instead of emitting
        // a warm Linking event. Check the initial URL before waiting for an event.
        if (!returnedUrl) {
          returnedUrl = await Linking.getInitialURL();
        }
        if (!returnedUrl) {
          returnedUrl = await Promise.race([
            deepLinkPromise,
            new Promise(resolve => setTimeout(() => resolve(null), 12000)),
          ]);
        }
        // Check once more after the browser has dismissed; the app may have
        // resumed from a cold-start intent while the promise was waiting.
        if (!returnedUrl) {
          returnedUrl = await Linking.getInitialURL();
        }
        if (!returnedUrl) {
          throw new Error(
            `Android не передал ссылку возврата в приложение. Ответ браузера: ${result.type || 'неизвестно'}. Проверь, что установлена именно новая сборка с поддержкой ссылки samurai://auth/callback.`
          );
        }
        result = { type: 'success', url: returnedUrl };
      } finally {
        linkingSubscription.remove();
      }

      const callbackUrl = new URL(result.url);
      const code = callbackUrl.searchParams.get('code');
      const errorDescription =
        callbackUrl.searchParams.get('error_description') ||
        callbackUrl.searchParams.get('error') ||
        callbackUrl.searchParams.get('error_message');
      if (errorDescription) throw new Error(decodeURIComponent(errorDescription));
      if (!code) {
        const returnedParams = [...callbackUrl.searchParams.keys()].join(', ') || 'нет';
        throw new Error(`Telegram вернул приложение без кода авторизации. Параметры ответа: ${returnedParams}. Адрес возврата: ${callbackUrl.protocol}//${callbackUrl.host}${callbackUrl.pathname}`);
      }

      const { data: sessionData, error: exchangeError } =
        await supabase.auth.exchangeCodeForSession(code);
      if (exchangeError) throw exchangeError;
      if (!sessionData?.session) {
        const { data: currentSession, error: sessionError } = await supabase.auth.getSession();
        if (sessionError) throw sessionError;
        if (!currentSession?.session) {
          throw new Error('Код принят, но Supabase не создал сессию. Нужно проверить настройки Telegram OIDC и PKCE.');
        }
      }
    } catch (error) {
      Alert.alert('Не удалось войти через Telegram', error?.message || 'Попробуй ещё раз.');
    } finally {
      setAuthBusy(false);
    }
  }

  async function requestBooking() {
    if (!selected) return;
    setBusy(true);
    const { data: booking, error } = await supabase.from('bookings').insert({
      pc_display_name: selected, user_id: session.user.id, status: 'pending'
    }).select('id').single();
    setBusy(false);
    if (error) Alert.alert('Не удалось отправить бронь', error.message);
    else {
      await notifyAdmins('booking_requested', booking.id, 'Новая бронь', `Поступила заявка на ${selected}.`);
      Alert.alert('Заявка отправлена', 'Администратор должен подтвердить бронирование.');
      setSelected(null);
      await Promise.all([loadAvailability(), loadMyBookings()]);
    }
  }

  async function adminBookingAction(id, action) {
    setBusy(true);
    const { error } = await supabase.rpc(action, { booking_id: id });
    setBusy(false);
    if (error) Alert.alert('Не удалось выполнить действие', error.message);
    else await Promise.all([loadAdminBookings(), loadAvailability()]);
  }

  async function adminUpdateBooking(id, status) {
    setBusy(true);
    const { error } = await supabase.rpc('admin_update_booking_status', { booking_id: id, new_status: status });
    setBusy(false);
    if (error) Alert.alert('Не удалось обновить бронь', error.message);
    else await Promise.all([loadAdminBookings(), loadAvailability()]);
  }

  async function setPcMaintenance(pcName, maintenance) {
    setBusy(true);
    const { error } = await supabase.rpc('admin_set_pc_status', {
      pc_name: pcName, new_status: maintenance ? 'maintenance' : 'available'
    });
    setBusy(false);
    if (error) Alert.alert('Не удалось изменить статус ПК', error.message);
    else await loadAvailability();
  }

  async function arrive(id) {
    setBusy(true);
    const { error } = await supabase.rpc('mark_booking_arrived', { booking_id: id });
    setBusy(false);
    if (error) Alert.alert('Не удалось отметить прибытие', error.message);
    else {
      await notifyAdmins('customer_arrived', id, 'Клиент прибыл', 'Клиент отметил прибытие в клуб.');
      await Promise.all([loadMyBookings(), loadAvailability()]);
      Alert.alert('Готово', 'Отметка о прибытии сохранена. Администратор получит уведомление.');
    }
  }

  function changeQuantity(id, delta) {
    setCart(current => {
      const next = { ...current };
      const amount = (next[id] || 0) + delta;
      if (amount <= 0) delete next[id];
      else next[id] = Math.min(amount, 20);
      return next;
    });
  }

  async function placeFoodOrder() {
    if (!cartItems.length) return Alert.alert('Корзина пуста', 'Добавь блюда перед отправкой заказа.');
    setBusy(true);
    const payload = cartItems.map(item => ({ menu_item_id: item.id, quantity: item.quantity }));
    const { data, error } = await supabase.rpc('place_food_order', {
      items: payload,
      customer_note: note.trim() || null
    });
    setBusy(false);
    if (error) return Alert.alert('Не удалось оформить заказ', error.message);
    await notifyAdmins('food_ordered', data, 'Новый заказ еды', `Получен заказ на ${cartTotal} ₽.`);
    setCart({});
    setNote('');
    await Promise.all([loadFoodOrders(), loadAdminFoodOrders()]);
    Alert.alert('Заказ отправлен', 'Клуб получил твой заказ. Оплата производится на месте.');
    setScreen('orders');
  }

  async function updateFoodOrder(id, status) {
    setBusy(true);
    const { error } = await supabase.rpc('admin_update_food_order', { order_id: id, new_status: status });
    setBusy(false);
    if (error) Alert.alert('Не удалось обновить заказ', error.message);
    else await Promise.all([loadAdminFoodOrders(), loadFoodOrders()]);
  }

  async function refreshAll() {
    setLoading(true);
    await Promise.all([loadAvailability(), loadMenu(), loadMyBookings(), loadFoodOrders()]);
    if (isAdmin) await Promise.all([loadAdminBookings(), loadAdminFoodOrders()]);
    setLoading(false);
  }

  if (!supabase) return (
    <SafeAreaView style={styles.safe}><StatusBar style="light"/>
      <View style={styles.center}><Brand/><Text style={styles.heading}>ПОДКЛЮЧЕНИЕ НЕ НАСТРОЕНО</Text>
        <Text style={styles.note}>Добавь URL проекта Supabase и публичный publishable key в переменные окружения сборки.</Text>
      </View>
    </SafeAreaView>
  );

  if (!session) return (
    <SafeAreaView style={styles.safe}><StatusBar style="light"/>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.flex}>
        <ScrollView contentContainerStyle={styles.container}>
          <Brand/><Text style={styles.heading}>ВХОД В АККАУНТ</Text>
          <Text style={styles.note}>Войди через Telegram. Номер телефона и SMS-код не потребуются.</Text>
          <GoldButton title={authBusy ? 'ПОДОЖДИ…' : 'ВОЙТИ ЧЕРЕЗ TELEGRAM'}
            onPress={signInWithTelegram} disabled={authBusy}/>
          <Text style={styles.footer}>Продолжая, ты соглашаешься с правилами клуба и политикой конфиденциальности.</Text>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );

  const nav = [
    ['booking','БРОНЬ'], ['food','ЕДА'], ['mine','МОИ БРОНИ'], ['orders','МОИ ЗАКАЗЫ'],
    ...(isAdmin ? [['admin','АДМИН']] : []), ['profile','ПРОФИЛЬ']
  ];

  return (
    <SafeAreaView style={styles.safe}><StatusBar style="light"/>
      <ScrollView contentContainerStyle={styles.container}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={refreshAll} tintColor={GOLD}/>}>
        <Brand/>
        <View style={styles.nav}>
          {nav.map(([key,label]) => <TouchableOpacity key={key} onPress={() => setScreen(key)}
            style={[styles.navItem,screen===key&&styles.navActive]}>
            <Text style={[styles.navText,screen===key&&styles.navTextActive]}>{label}</Text>
          </TouchableOpacity>)}
        </View>

        {screen==='booking' && <>
          <Text style={styles.heading}>БРОНИРОВАНИЕ ПК</Text>
          <Text style={styles.note}>Выбери зону и компьютер. Бронь бесплатная, оплата производится в клубе.</Text>
          <View style={styles.tabs}>{TYPES.map(t=><TouchableOpacity key={t.title}
            onPress={()=>{setCategory(t.title);setSelected(null);}}
            style={[styles.tab,category===t.title&&styles.tabActive]}>
            <Text style={[styles.tabText,category===t.title&&styles.tabTextActive]}>{t.title}</Text>
          </TouchableOpacity>)}</View>
          {loading ? <ActivityIndicator color={GOLD}/> : <View style={styles.pcGrid}>
            {active.ids.map(id=>{
              const status=availability[id]||'available';
              const disabled=status!=='available';
              return <TouchableOpacity key={id} disabled={disabled} onPress={()=>setSelected(id)}
                style={[styles.pc,selected===id&&styles.pcSelected,disabled&&styles.pcDisabled]}>
                <Text style={[styles.pcText,selected===id&&styles.pcTextSelected]}>{id.replace(category+' ','')}</Text>
                <Text style={styles.pcStatus}>{status==='available'?'СВОБОДЕН':status==='maintenance'?'ОБСЛУЖИВАНИЕ':'ЗАНЯТ'}</Text>
              </TouchableOpacity>;
            })}
          </View>}
          <Text style={styles.selected}>Выбрано: {selected||'ничего не выбрано'}</Text>
          <GoldButton title={busy?'ОТПРАВКА…':'ОТПРАВИТЬ ЗАЯВКУ'} onPress={requestBooking} disabled={!selected||busy}/>
          <Text style={styles.footer}>Бронь подтверждает администратор клуба.</Text>
        </>}

        {screen==='food' && <>
          <Text style={styles.heading}>МЕНЮ КЛУБА</Text>
          <Text style={styles.note}>Выбирай блюда и отправляй заказ. Оплата производится в клубе.</Text>
          {menu.length===0 ? <Text style={styles.note}>Меню пока не загружено. Администратору нужно применить SQL-файл меню в Supabase.</Text> :
            menu.map(item=><View key={item.id} style={styles.menuCard}>
              <View style={styles.menuInfo}><Text style={styles.cardTitle}>{item.name}</Text>
                <Text style={styles.cardMeta}>{item.price_rub} ₽</Text></View>
              <View style={styles.qtyRow}>
                <TouchableOpacity style={styles.qtyButton} onPress={()=>changeQuantity(item.id,-1)}><Text style={styles.qtyText}>−</Text></TouchableOpacity>
                <Text style={styles.qtyValue}>{cart[item.id]||0}</Text>
                <TouchableOpacity style={styles.qtyButton} onPress={()=>changeQuantity(item.id,1)}><Text style={styles.qtyText}>+</Text></TouchableOpacity>
              </View>
            </View>)}
          {cartItems.length>0 && <>
            <Text style={styles.subheading}>ТВОЙ ЗАКАЗ</Text>
            {cartItems.map(item=><Text key={item.id} style={styles.cartLine}>{item.name} × {item.quantity} · {item.price_rub*item.quantity} ₽</Text>)}
            <Text style={styles.total}>ИТОГО: {cartTotal} ₽</Text>
            <TextInput value={note} onChangeText={setNote} placeholder="Комментарий к заказу (необязательно)"
              placeholderTextColor="#777" style={styles.input}/>
            <GoldButton title={busy?'ОТПРАВКА…':'ОФОРМИТЬ ЗАКАЗ'} onPress={placeFoodOrder} disabled={busy}/>
          </>}
        </>}

        {screen==='mine' && <>
          <Text style={styles.heading}>МОИ БРОНИРОВАНИЯ</Text>
          {myBookings.length===0?<Text style={styles.note}>Пока нет заявок на бронирование.</Text>:
            myBookings.map(b=><View key={b.id} style={styles.bookingCard}>
              <Text style={styles.cardTitle}>{b.pc_display_name}</Text>
              <Text style={styles.cardMeta}>Статус: {bookingStatusLabel(b.status)}</Text>
              {b.status==='confirmed'&&<GoldButton title="Я НА МЕСТЕ!" onPress={()=>arrive(b.id)} disabled={busy}/>}
            </View>)}
          <GoldButton title="ОБНОВИТЬ" secondary onPress={loadMyBookings}/>
        </>}

        {screen==='orders' && <>
          <Text style={styles.heading}>МОИ ЗАКАЗЫ</Text>
          {foodOrders.length===0?<Text style={styles.note}>Заказов пока нет.</Text>:
            foodOrders.map(order=><View key={order.id} style={styles.bookingCard}>
              <Text style={styles.cardTitle}>ЗАКАЗ · {order.total_rub} ₽</Text>
              <Text style={styles.cardMeta}>Статус: {FOOD_STATUS[order.status]||order.status}</Text>
              {(order.food_order_items||[]).map((item,i)=><Text key={i} style={styles.cartLine}>{item.item_name} × {item.quantity} · {item.line_total_rub} ₽</Text>)}
              {!!order.customer_note&&<Text style={styles.cardMeta}>Комментарий: {order.customer_note}</Text>}
              <Text style={styles.smallMeta}>{new Date(order.created_at).toLocaleString('ru-RU')}</Text>
            </View>)}
          <GoldButton title="ОБНОВИТЬ" secondary onPress={loadFoodOrders}/>
        </>}

        {screen==='admin' && isAdmin && <>
          <Text style={styles.heading}>ПАНЕЛЬ АДМИНИСТРАТОРА</Text>
          <Text style={styles.note}>Обновление заявок автоматически каждые 15 секунд, пока открыта панель.</Text>
          <Text style={styles.subheading}>БРОНИРОВАНИЯ</Text>
          {adminBookings.length===0?<Text style={styles.note}>Активных заявок нет.</Text>:
            adminBookings.map(b=><View key={b.id} style={styles.bookingCard}>
              <Text style={styles.cardTitle}>{b.pc_display_name}</Text>
              <Text style={styles.cardMeta}>Статус: {bookingStatusLabel(b.status)}</Text>
              <Text style={styles.smallMeta}>Клиент ID: {b.user_id}</Text>
              {b.status==='pending'&&<GoldButton title="ПОДТВЕРДИТЬ · 15 МИНУТ" onPress={()=>adminBookingAction(b.id,'admin_confirm_booking')} disabled={busy}/>}
              {b.status==='arrived'&&<><Text style={styles.arrived}>КЛИЕНТ НА МЕСТЕ</Text><GoldButton compact title="ЗАВЕРШИТЬ БРОНЬ" onPress={()=>adminUpdateBooking(b.id,'completed')} disabled={busy}/></>}
              {b.status!=='arrived'&&<GoldButton compact secondary title="ОТМЕНИТЬ БРОНЬ" onPress={()=>adminUpdateBooking(b.id,'cancelled')} disabled={busy}/>}

            </View>)}
          <GoldButton title="ОБНОВИТЬ БРОНИ" secondary onPress={loadAdminBookings}/>
          <Text style={styles.subheading}>УПРАВЛЕНИЕ КОМПЬЮТЕРАМИ</Text>
          <Text style={styles.note}>Можно временно закрыть свободный компьютер на обслуживание.</Text>
          {TYPES.flatMap(group=>group.ids).map(pcName=><View key={pcName} style={styles.pcAdminRow}>
            <Text style={styles.pcAdminName}>{pcName}</Text>
            <Text style={styles.pcAdminStatus}>{availability[pcName]==='maintenance'?'ОБСЛУЖИВАНИЕ':availability[pcName]==='available'?'СВОБОДЕН':'ЗАНЯТ'}</Text>
            {(availability[pcName]==='maintenance'||availability[pcName]==='available')&&
              <TouchableOpacity onPress={()=>setPcMaintenance(pcName,availability[pcName]!=='maintenance')} style={styles.maintenanceButton}>
                <Text style={styles.maintenanceText}>{availability[pcName]==='maintenance'?'ОТКРЫТЬ':'ЗАКРЫТЬ'}</Text>
              </TouchableOpacity>}
          </View>)}
          <Text style={styles.subheading}>ЗАКАЗЫ ЕДЫ</Text>
          {adminFoodOrders.length===0?<Text style={styles.note}>Новых заказов нет.</Text>:
            adminFoodOrders.map(order=><View key={order.id} style={styles.bookingCard}>
              <Text style={styles.cardTitle}>ЗАКАЗ · {order.total_rub} ₽</Text>
              <Text style={styles.cardMeta}>Статус: {FOOD_STATUS[order.status]||order.status}</Text>
              <Text style={styles.smallMeta}>Клиент ID: {order.user_id}</Text>
              {(order.food_order_items||[]).map((item,i)=><Text key={i} style={styles.cartLine}>{item.item_name} × {item.quantity} · {item.line_total_rub} ₽</Text>)}
              {!!order.customer_note&&<Text style={styles.cardMeta}>Комментарий: {order.customer_note}</Text>}
              {order.status==='new'&&<GoldButton compact title="ПРИНЯТЬ" onPress={()=>updateFoodOrder(order.id,'accepted')} disabled={busy}/>}
              {order.status==='accepted'&&<GoldButton compact title="НАЧАТЬ ГОТОВИТЬ" onPress={()=>updateFoodOrder(order.id,'preparing')} disabled={busy}/>}
              {order.status==='preparing'&&<GoldButton compact title="ГОТОВО" onPress={()=>updateFoodOrder(order.id,'ready')} disabled={busy}/>}
              {order.status==='ready'&&<GoldButton compact title="ВЫДАНО" onPress={()=>updateFoodOrder(order.id,'completed')} disabled={busy}/>}
              <GoldButton compact secondary title="ОТМЕНИТЬ" onPress={()=>updateFoodOrder(order.id,'cancelled')} disabled={busy}/>
            </View>)}
          <GoldButton title="ОБНОВИТЬ ЗАКАЗЫ" secondary onPress={loadAdminFoodOrders}/>
        </>}

        {screen==='profile' && <>
          <Text style={styles.heading}>ПРОФИЛЬ</Text>
          <Text style={styles.note}>Телефон: {session.user.phone||'не указан'}\nРоль: {isAdmin?'Администратор':'Клиент'}</Text>
          <GoldButton title="ВЫЙТИ ИЗ АККАУНТА" secondary onPress={()=>supabase.auth.signOut()}/>
        </>}
      </ScrollView>
    </SafeAreaView>
  );
}

function bookingStatusLabel(s) {
  return ({pending:'Ожидает подтверждения',confirmed:'Подтверждена',arrived:'Клиент на месте',cancelled:'Отменена',completed:'Завершена',expired:'Истекла'})[s]||s;
}

const styles = StyleSheet.create({
  safe:{flex:1,backgroundColor:'#090909'}, flex:{flex:1}, container:{padding:22,paddingBottom:48},
  center:{flex:1,justifyContent:'center',padding:24}, eyebrow:{color:'#8E8A80',fontSize:10,letterSpacing:3,textAlign:'center',marginTop:18},
  logo:{color:GOLD,fontSize:38,fontWeight:'900',letterSpacing:5,textAlign:'center',marginTop:8},
  sublogo:{color:'#E8E3D8',fontSize:12,letterSpacing:6,textAlign:'center',marginTop:2},
  rule:{height:1,backgroundColor:'#5D4926',marginVertical:24}, heading:{color:GOLD,fontSize:19,fontWeight:'800',letterSpacing:2},
  subheading:{color:GOLD,fontSize:14,fontWeight:'900',letterSpacing:1,marginTop:24,marginBottom:10},
  note:{color:'#AAA59A',fontSize:13,lineHeight:20,marginTop:8,marginBottom:18},
  input:{borderWidth:1,borderColor:'#51452F',borderRadius:7,padding:15,color:'#F4EFE5',marginBottom:12,backgroundColor:'#151515'},
  button:{backgroundColor:GOLD,padding:16,alignItems:'center',borderRadius:7,marginTop:8},
  compactButton:{padding:12}, buttonDisabled:{opacity:.45},
  buttonText:{color:'#111',fontWeight:'900',letterSpacing:1}, secondaryButton:{backgroundColor:'transparent',borderWidth:1,borderColor:'#6C5935'},
  secondaryButtonText:{color:GOLD}, nav:{flexDirection:'row',flexWrap:'wrap',gap:7,marginBottom:22},
  navItem:{borderWidth:1,borderColor:'#51452F',paddingVertical:9,paddingHorizontal:10,borderRadius:6},
  navActive:{backgroundColor:GOLD,borderColor:GOLD}, navText:{color:'#C9C1B2',fontSize:9,fontWeight:'800'},
  navTextActive:{color:'#111'}, tabs:{flexDirection:'row',flexWrap:'wrap',gap:8,marginBottom:18},
  tab:{borderWidth:1,borderColor:'#51452F',paddingVertical:10,paddingHorizontal:13,borderRadius:6},
  tabActive:{backgroundColor:GOLD,borderColor:GOLD}, tabText:{color:'#C9C1B2',fontSize:11,fontWeight:'700'},
  tabTextActive:{color:'#111'}, pcGrid:{flexDirection:'row',flexWrap:'wrap',gap:10},
  pc:{width:'22%',minWidth:68,flexGrow:1,borderWidth:1,borderColor:'#4C463B',borderRadius:7,paddingVertical:14,alignItems:'center',backgroundColor:'#151515'},
  pcSelected:{borderColor:GOLD,backgroundColor:'#302617'}, pcDisabled:{opacity:.35},
  pcText:{color:'#EEE8DC',fontWeight:'800',fontSize:15}, pcTextSelected:{color:GOLD},
  pcStatus:{color:'#928A7B',fontSize:8,marginTop:5,letterSpacing:1},
  selected:{color:'#C8C0B1',marginTop:22,marginBottom:12,fontSize:13},
  footer:{color:'#777166',fontSize:11,lineHeight:17,textAlign:'center',marginTop:16},
  bookingCard:{backgroundColor:'#151515',borderWidth:1,borderColor:'#51452F',borderRadius:8,padding:14,marginBottom:10},
  menuCard:{backgroundColor:'#151515',borderWidth:1,borderColor:'#51452F',borderRadius:8,padding:14,marginBottom:9,flexDirection:'row',alignItems:'center',justifyContent:'space-between'},
  menuInfo:{flex:1,paddingRight:10}, cardTitle:{color:GOLD,fontWeight:'900',fontSize:15},
  cardMeta:{color:'#B8B1A5',fontSize:12,marginTop:6,marginBottom:8},
  smallMeta:{color:'#777166',fontSize:10,marginTop:6},
  qtyRow:{flexDirection:'row',alignItems:'center',gap:12}, qtyButton:{width:32,height:32,borderWidth:1,borderColor:'#6C5935',borderRadius:6,alignItems:'center',justifyContent:'center'},
  qtyText:{color:GOLD,fontSize:20,fontWeight:'800'}, qtyValue:{color:'#F4EFE5',fontWeight:'800',minWidth:16,textAlign:'center'},
  cartLine:{color:'#D0C8B8',fontSize:12,lineHeight:19}, total:{color:GOLD,fontSize:18,fontWeight:'900',marginTop:14,marginBottom:8},
  arrived:{color:'#75C58B',fontSize:12,fontWeight:'900',marginTop:8},
  pcAdminRow:{flexDirection:'row',alignItems:'center',paddingVertical:9,borderBottomWidth:1,borderBottomColor:'#29251D',gap:8},
  pcAdminName:{color:'#EEE8DC',fontSize:11,fontWeight:'800',flex:1},
  pcAdminStatus:{color:'#AFA797',fontSize:9},
  maintenanceButton:{borderWidth:1,borderColor:'#6C5935',paddingVertical:6,paddingHorizontal:8,borderRadius:5},
  maintenanceText:{color:GOLD,fontSize:9,fontWeight:'900'}
});
