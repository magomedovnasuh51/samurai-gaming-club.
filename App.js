import React, { useEffect, useMemo, useState } from 'react';
import { SafeAreaView, View, Text, TextInput, TouchableOpacity, ActivityIndicator, Alert, StyleSheet, ScrollView, KeyboardAvoidingView, Platform } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { supabase } from './src/supabase';

const GOLD = '#D6AE55';
const TYPES = [
  { title: 'STANDARD', ids: Array.from({ length: 12 }, (_, i) => `STANDARD ${String(i + 1).padStart(2, '0')}`) },
  { title: 'VIP', ids: Array.from({ length: 16 }, (_, i) => `VIP ${String(i + 1).padStart(2, '0')}`) },
  { title: 'BOOTCAMP', ids: Array.from({ length: 5 }, (_, i) => `BOOTCAMP ${String(i + 1).padStart(2, '0')}`) },
  { title: 'DUO', ids: ['DUO 01-A', 'DUO 01-B', 'DUO 02-A', 'DUO 02-B'] },
];

function GoldButton({ title, onPress, disabled, secondary }) {
  return <TouchableOpacity onPress={onPress} disabled={disabled} style={[styles.button, secondary && styles.secondaryButton, disabled && styles.buttonDisabled]}><Text style={[styles.buttonText, secondary && styles.secondaryButtonText]}>{title}</Text></TouchableOpacity>;
}

export default function App() {
  const [session, setSession] = useState(null);
  const [profile, setProfile] = useState(null);
  const [phone, setPhone] = useState('');
  const [otp, setOtp] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  const [screen, setScreen] = useState('booking');
  const [category, setCategory] = useState('STANDARD');
  const [selected, setSelected] = useState(null);
  const [availability, setAvailability] = useState({});
  const [myBookings, setMyBookings] = useState([]);
  const [adminBookings, setAdminBookings] = useState([]);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);

  const active = useMemo(() => TYPES.find(x => x.title === category), [category]);
  const isAdmin = profile?.role === 'admin';

  useEffect(() => {
    if (!supabase) return;
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data: listener } = supabase.auth.onAuthStateChange((_event, next) => setSession(next));
    return () => listener.subscription.unsubscribe();
  }, []);

  useEffect(() => { if (session?.user) loadProfile(); else setProfile(null); }, [session]);
  useEffect(() => { loadAvailability(); }, []);
  useEffect(() => { if (session?.user) loadMyBookings(); }, [session]);
  useEffect(() => { if (isAdmin && screen === 'admin') loadAdminBookings(); }, [isAdmin, screen]);

  async function loadProfile() {
    const { data } = await supabase.from('profiles').select('phone, role').eq('id', session?.user?.id || (await supabase.auth.getUser()).data.user.id).maybeSingle();
    setProfile(data || { role: 'customer' });
  }
  async function loadAvailability() {
    if (!supabase) return;
    setLoading(true);
    const { data } = await supabase.from('pcs').select('display_name,status');
    if (data) setAvailability(Object.fromEntries(data.map(pc => [pc.display_name, pc.status])));
    setLoading(false);
  }
  async function loadMyBookings() {
    const { data } = await supabase.from('bookings').select('id,pc_display_name,status,created_at,hold_expires_at').order('created_at', { ascending: false }).limit(30);
    setMyBookings(data || []);
  }
  async function loadAdminBookings() {
    const { data, error } = await supabase.from('bookings').select('id,pc_display_name,status,created_at,hold_expires_at,user_id').in('status', ['pending','confirmed','arrived']).order('created_at');
    if (error) Alert.alert('Панель администратора', error.message);
    setAdminBookings(data || []);
  }
  async function sendCode() {
    if (!supabase) return Alert.alert('Нужна настройка сервера', 'Сначала подключим проект Supabase.');
    if (!phone.trim()) return Alert.alert('Номер телефона', 'Введи номер в международном формате, например +79991234567.');
    setAuthBusy(true);
    const { error } = await supabase.auth.signInWithOtp({ phone: phone.trim() });
    setAuthBusy(false);
    if (error) Alert.alert('Не удалось отправить код', error.message);
    else setOtpSent(true);
  }
  async function verifyCode() {
    setAuthBusy(true);
    const { error } = await supabase.auth.verifyOtp({ phone: phone.trim(), token: otp.trim(), type: 'sms' });
    setAuthBusy(false);
    if (error) Alert.alert('Неверный код', error.message);
    else { setOtpSent(false); setOtp(''); }
  }
  async function requestBooking() {
    if (!session) return Alert.alert('Нужен вход', 'Войди по номеру телефона, чтобы отправить заявку.');
    if (!selected) return;
    setBusy(true);
    const { error } = await supabase.from('bookings').insert({ pc_display_name: selected, user_id: session.user.id, status: 'pending' });
    setBusy(false);
    if (error) Alert.alert('Не удалось отправить бронь', error.message);
    else { Alert.alert('Заявка отправлена', 'Администратор должен подтвердить бронирование.'); setSelected(null); await Promise.all([loadAvailability(), loadMyBookings()]); }
  }
  async function adminAction(id, action) {
    setBusy(true);
    const { error } = await supabase.rpc(action, { booking_id: id });
    setBusy(false);
    if (error) Alert.alert('Не удалось выполнить действие', error.message);
    else { await Promise.all([loadAdminBookings(), loadAvailability()]); }
  }
  async function arrive(id) {
    setBusy(true);
    const { error } = await supabase.rpc('mark_booking_arrived', { booking_id: id });
    setBusy(false);
    if (error) Alert.alert('Не удалось отметить прибытие', error.message);
    else { await Promise.all([loadMyBookings(), loadAvailability()]); Alert.alert('Готово', 'Администратор получит отметку о прибытии в панели.'); }
  }

  if (!supabase) return <SafeAreaView style={styles.safe}><StatusBar style="light"/><View style={styles.center}><Brand/><Text style={styles.heading}>ПОДКЛЮЧЕНИЕ НЕ НАСТРОЕНО</Text><Text style={styles.note}>Добавь URL проекта Supabase и публичный anon key в файл .env. После этого включим авторизацию и онлайн-бронирование.</Text></View></SafeAreaView>;

  if (!session) return <SafeAreaView style={styles.safe}><StatusBar style="light"/><KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.flex}><ScrollView contentContainerStyle={styles.container}><Brand/><Text style={styles.heading}>ВХОД В АККАУНТ</Text><Text style={styles.note}>Введи номер телефона. Мы отправим одноразовый код для входа.</Text><TextInput value={phone} onChangeText={setPhone} placeholder="+7 999 123-45-67" placeholderTextColor="#777" keyboardType="phone-pad" style={styles.input}/>{otpSent && <TextInput value={otp} onChangeText={setOtp} placeholder="Код из SMS" placeholderTextColor="#777" keyboardType="number-pad" style={styles.input}/>}<GoldButton title={authBusy ? 'ПОДОЖДИ…' : otpSent ? 'ПОДТВЕРДИТЬ КОД' : 'ПОЛУЧИТЬ КОД'} onPress={otpSent ? verifyCode : sendCode} disabled={authBusy}/><Text style={styles.footer}>Продолжая, ты соглашаешься с правилами клуба и политикой конфиденциальности.</Text></ScrollView></KeyboardAvoidingView></SafeAreaView>;

  return <SafeAreaView style={styles.safe}><StatusBar style="light"/><ScrollView contentContainerStyle={styles.container}><Brand/><View style={styles.nav}>{[['booking','БРОНЬ'],['mine','МОИ БРОНИ'],...(isAdmin ? [['admin','АДМИН']] : []),['profile','ПРОФИЛЬ']].map(([key,label])=><TouchableOpacity key={key} onPress={()=>setScreen(key)} style={[styles.navItem,screen===key&&styles.navActive]}><Text style={[styles.navText,screen===key&&styles.navTextActive]}>{label}</Text></TouchableOpacity>)}</View>
    {screen==='booking' && <><Text style={styles.heading}>БРОНИРОВАНИЕ ПК</Text><Text style={styles.note}>Выбери зону и компьютер. Бронь бесплатная, оплата производится в клубе.</Text><View style={styles.tabs}>{TYPES.map(t=><TouchableOpacity key={t.title} onPress={()=>{setCategory(t.title);setSelected(null);}} style={[styles.tab,category===t.title&&styles.tabActive]}><Text style={[styles.tabText,category===t.title&&styles.tabTextActive]}>{t.title}</Text></TouchableOpacity>)}</View>{loading?<ActivityIndicator color={GOLD}/>:<View style={styles.pcGrid}>{active.ids.map(id=>{const status=availability[id]||'available';const disabled=status!=='available';return <TouchableOpacity key={id} disabled={disabled} onPress={()=>setSelected(id)} style={[styles.pc,selected===id&&styles.pcSelected,disabled&&styles.pcDisabled]}><Text style={[styles.pcText,selected===id&&styles.pcTextSelected]}>{id.replace(category+' ','')}</Text><Text style={styles.pcStatus}>{disabled?'НЕДОСТУПЕН':'СВОБОДЕН'}</Text></TouchableOpacity>;})}</View>}<Text style={styles.selected}>Выбрано: {selected||'ничего не выбрано'}</Text><GoldButton title={busy?'ОТПРАВКА…':'ОТПРАВИТЬ ЗАЯВКУ'} onPress={requestBooking} disabled={!selected||busy}/><Text style={styles.footer}>Бронь подтверждает администратор клуба.</Text></>}
    {screen==='mine' && <><Text style={styles.heading}>МОИ БРОНИРОВАНИЯ</Text>{myBookings.length===0?<Text style={styles.note}>Пока нет заявок на бронирование.</Text>:myBookings.map(b=><View key={b.id} style={styles.bookingCard}><Text style={styles.cardTitle}>{b.pc_display_name}</Text><Text style={styles.cardMeta}>Статус: {statusLabel(b.status)}</Text>{b.status==='confirmed'&&<GoldButton title="Я НА МЕСТЕ!" onPress={()=>arrive(b.id)} disabled={busy}/>}</View>)}<GoldButton title="ОБНОВИТЬ" secondary onPress={loadMyBookings}/></>}
    {screen==='admin' && isAdmin && <><Text style={styles.heading}>ПАНЕЛЬ АДМИНИСТРАТОРА</Text><Text style={styles.note}>Заявки, ожидающие подтверждения, и активные брони.</Text>{adminBookings.length===0?<Text style={styles.note}>Нет заявок, требующих действий.</Text>:adminBookings.map(b=><View key={b.id} style={styles.bookingCard}><Text style={styles.cardTitle}>{b.pc_display_name}</Text><Text style={styles.cardMeta}>Статус: {statusLabel(b.status)}</Text>{b.status==='pending'&&<GoldButton title="ПОДТВЕРДИТЬ БРОНЬ" onPress={()=>adminAction(b.id,'admin_confirm_booking')} disabled={busy}/>}</View>)}<GoldButton title="ОБНОВИТЬ ЗАЯВКИ" secondary onPress={loadAdminBookings}/></>}
    {screen==='profile' && <><Text style={styles.heading}>ПРОФИЛЬ</Text><Text style={styles.note}>Телефон: {session.user.phone||'не указан'}\nРоль: {isAdmin?'Администратор':'Клиент'}</Text><GoldButton title="ВЫЙТИ ИЗ АККАУНТА" secondary onPress={()=>supabase.auth.signOut()}/></>}
    </ScrollView></SafeAreaView>;
}
function statusLabel(s){return ({pending:'Ожидает подтверждения',confirmed:'Подтверждена',arrived:'Клиент на месте',cancelled:'Отменена',completed:'Завершена',expired:'Истекла'})[s]||s;}
function Brand(){return <><Text style={styles.eyebrow}>24/7 GAMING EXPERIENCE</Text><Text style={styles.logo}>SAMURAI</Text><Text style={styles.sublogo}>GAMING CLUB</Text><View style={styles.rule}/></>;}
const styles=StyleSheet.create({safe:{flex:1,backgroundColor:'#090909'},flex:{flex:1},container:{padding:22,paddingBottom:48},center:{flex:1,justifyContent:'center',padding:24},eyebrow:{color:'#8E8A80',fontSize:10,letterSpacing:3,textAlign:'center',marginTop:18},logo:{color:GOLD,fontSize:38,fontWeight:'900',letterSpacing:5,textAlign:'center',marginTop:8},sublogo:{color:'#E8E3D8',fontSize:12,letterSpacing:6,textAlign:'center',marginTop:2},rule:{height:1,backgroundColor:'#5D4926',marginVertical:24},heading:{color:GOLD,fontSize:19,fontWeight:'800',letterSpacing:2},note:{color:'#AAA59A',fontSize:13,lineHeight:20,marginTop:8,marginBottom:18},input:{borderWidth:1,borderColor:'#51452F',borderRadius:7,padding:15,color:'#F4EFE5',marginBottom:12,backgroundColor:'#151515'},button:{backgroundColor:GOLD,padding:16,alignItems:'center',borderRadius:7,marginTop:8},buttonDisabled:{opacity:.45},buttonText:{color:'#111',fontWeight:'900',letterSpacing:1},secondaryButton:{backgroundColor:'transparent',borderWidth:1,borderColor:'#6C5935'},secondaryButtonText:{color:GOLD},nav:{flexDirection:'row',flexWrap:'wrap',gap:7,marginBottom:22},navItem:{borderWidth:1,borderColor:'#51452F',paddingVertical:9,paddingHorizontal:10,borderRadius:6},navActive:{backgroundColor:GOLD,borderColor:GOLD},navText:{color:'#C9C1B2',fontSize:9,fontWeight:'800'},navTextActive:{color:'#111'},tabs:{flexDirection:'row',flexWrap:'wrap',gap:8,marginBottom:18},tab:{borderWidth:1,borderColor:'#51452F',paddingVertical:10,paddingHorizontal:13,borderRadius:6},tabActive:{backgroundColor:GOLD,borderColor:GOLD},tabText:{color:'#C9C1B2',fontSize:11,fontWeight:'700'},tabTextActive:{color:'#111'},pcGrid:{flexDirection:'row',flexWrap:'wrap',gap:10},pc:{width:'22%',minWidth:68,flexGrow:1,borderWidth:1,borderColor:'#4C463B',borderRadius:7,paddingVertical:14,alignItems:'center',backgroundColor:'#151515'},pcSelected:{borderColor:GOLD,backgroundColor:'#302617'},pcDisabled:{opacity:.35},pcText:{color:'#EEE8DC',fontWeight:'800',fontSize:15},pcTextSelected:{color:GOLD},pcStatus:{color:'#928A7B',fontSize:8,marginTop:5,letterSpacing:1},selected:{color:'#C8C0B1',marginTop:22,marginBottom:12,fontSize:13},footer:{color:'#777166',fontSize:11,lineHeight:17,textAlign:'center',marginTop:16},bookingCard:{backgroundColor:'#151515',borderWidth:1,borderColor:'#51452F',borderRadius:8,padding:14,marginBottom:10},cardTitle:{color:GOLD,fontWeight:'900',fontSize:15},cardMeta:{color:'#B8B1A5',fontSize:12,marginTop:6,marginBottom:8}});
