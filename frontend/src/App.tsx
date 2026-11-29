import { useState, useEffect, useCallback } from 'react';
import { createSession, getFarms } from './api/client';
import { useAppStore, profileFromFarm } from './store/useAppStore';
import Sidebar from './components/Sidebar';
import Toast from './components/Toast';
import Home from './pages/Home';
import Profile from './pages/Profile';
import Monitor from './pages/Monitor';
import Advisor from './pages/Advisor';
import Collect from './pages/Collect';
import Impact from './pages/Impact';
import Operator from './pages/Operator';
import Account from './pages/Account';

export default function App() {
  const [screen, setScreen] = useState('home');
  const { setSession, setProfile, setFarms, setFarm, activeFarmId } = useAppStore();

  const [offline, setOffline] = useState(false);

  const boot = useCallback(() => {
    setOffline(false);
    createSession()
      .then((data) => setSession(data.session_id))
      .catch(() => setOffline(true));
    getFarms()
      .then((farms) => {
        setFarms(farms);
        const current = useAppStore.getState().activeFarmId;
        const farm = farms.find((f) => f.farm_id === current) ?? farms[0];
        if (farm) {
          if (farm.farm_id !== current) setFarm(farm.farm_id);
          setProfile(profileFromFarm(farm));
        }
      })
      .catch(() => setOffline(true));
  }, [setSession, setProfile, setFarms, setFarm]);

  useEffect(() => { boot(); }, [boot]);

  const renderScreen = () => {
    switch (screen) {
      case 'home': return <Home setScreen={setScreen} />;
      case 'profile': return <Profile setScreen={setScreen} />;
      case 'monitor': return <Monitor setScreen={setScreen} />;
      case 'advisor': return <Advisor setScreen={setScreen} />;
      case 'collect': return <Collect setScreen={setScreen} />;
      case 'impact': return <Impact />;
      case 'operator': return <Operator />;
      case 'account': return <Account setScreen={setScreen} />;
      default: return <Home setScreen={setScreen} />;
    }
  };

  return (
    <div dir="rtl" className="shell">
      <Sidebar screen={screen} setScreen={setScreen} />
      <div className="main">
        <svg width="100%" height="10" aria-hidden="true" style={{ display: 'block' }}>
          <defs>
            <pattern id="sadu" width="36" height="10" patternUnits="userSpaceOnUse">
              <polygon points="0,10 9,0 18,10" fill="#0B5D3B" />
              <polygon points="18,0 27,10 36,0" fill="#C8A25A" />
            </pattern>
          </defs>
          <rect width="100%" height="10" fill="url(#sadu)" />
        </svg>
        {offline && (
          <div role="alert" style={{ background: '#FDECEC', color: '#8E1C1C', padding: '12px 20px', display: 'flex', gap: 12, alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap' }}>
            <span>تعذّر الاتصال بالخادم. تأكد أنه شغّال ثم أعد المحاولة.</span>
            <button className="btn2" style={{ minHeight: 36 }} onClick={boot}>إعادة المحاولة</button>
          </div>
        )}
        {/* key: عند تغيير المزرعة النشطة تُعاد تهيئة الصفحة لتعرض بياناتها */}
        <main className="content" key={`${screen}-${activeFarmId}`}>{renderScreen()}</main>

        {/* شريط سفلي يوضح أن البيانات محاكاة */}
        <div className="foot-note" style={{ maxWidth: 1080, margin: '0 auto', padding: '0 32px 28px', fontSize: 13.5, color: '#55615A', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span>فريق جُمّار · هاكاثون agentX. المزارع المعلّمة «حقيقية» أرقامها من إدخال أصحابها، وبقية المزارع <b>بيانات محاكاة تجريبية</b>.</span>
          <span style={{ fontSize: 12 }}>الأبحاث المذكورة مصادر حقيقية.</span>
        </div>
      </div>
      <Toast />
    </div>
  );
}
