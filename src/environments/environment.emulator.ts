// إعدادات التشغيل على Firebase Emulator Suite (لا تحتاج مشروع Firebase حقيقيًا): npm run emulators ثم npm run start:emulator
// ضع هنا إعدادات مشروع Firebase المشترك للفريق (Project settings ← General ← Your apps).
// كل الأعضاء يستخدمون نفس firebaseConfig. لا تضع أسرارًا حقيقية في مستودع عام.
export const environment = {
  production: false,
  firebase: {
    apiKey: 'demo-key',
    authDomain: 'YOUR_PROJECT.firebaseapp.com',
    projectId: 'demo-smart',
    storageBucket: 'YOUR_PROJECT.appspot.com',
    messagingSenderId: 'YOUR_SENDER_ID',
    appId: 'YOUR_APP_ID'
  },
  // true: يستخدم Firebase Emulator Suite (Auth: 9099, Firestore: 8080) بدل المشروع الحقيقي
  useEmulators: true,
  facepp: { key: 'YOUR_FACEPP_KEY', secret: 'YOUR_FACEPP_SECRET', outerId: 'event-platform-users' },
  cloudinary: { cloudName: 'YOUR_CLOUD_NAME', uploadPreset: 'YOUR_UNSIGNED_PRESET' },
  ollama: { url: 'http://localhost:11434', textModel: 'qwen2.5', visionModel: 'qwen2.5vl' },
  enableSeedPage: true
};
