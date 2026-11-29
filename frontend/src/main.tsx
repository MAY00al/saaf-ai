import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

// تسجيل خدمة العمل في نسخة الإنتاج فقط (حتى لا تتداخل مع npm run dev)
// وداخل غلاف iOS (عنوان capacitor://) لا حاجة لها ولا تعمل
if ('serviceWorker' in navigator && import.meta.env.PROD && location.protocol.startsWith('http')) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => { /* التطبيق يعمل بدونها */ });
  });
}
