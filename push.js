(() => {
  const button = document.getElementById('pushToggle');
  const status = document.getElementById('pushStatus');
  const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const standalone = navigator.standalone || matchMedia('(display-mode: standalone)').matches;
  const endpoint = window.MATCH_COUNTER_SUPABASE?.url?.replace(/\/$/,'') + '/functions/v1/match-push';
  let registration, subscription, publicKey;
  const apiKey = window.MATCH_COUNTER_SUPABASE?.anonKey;
  const authHeaders = {apikey:apiKey, Authorization:'Bearer '+apiKey};
  function show() {
    button.textContent = subscription ? 'Benachrichtigungen deaktivieren' : 'Benachrichtigungen aktivieren';
    status.textContent = subscription ? 'Benachrichtigungen sind auf diesem Gerät aktiviert.' : 'Erhalte eine Meldung, wenn ein Sieg eingetragen wird.';
  }
  async function send(action, sub) {
    const response = await fetch(endpoint,{method:'POST',headers:{...authHeaders,'Content-Type':'application/json'},body:JSON.stringify({action,subscription:sub.toJSON()})});
    if(!response.ok) throw new Error('Server nicht erreichbar oder Push noch nicht eingerichtet.');
  }
  if (!ios) {
    status.textContent = 'Push ist für die iOS-Web-App vorgesehen.';
    button.disabled = true; return;
  }
  if(ios && !standalone) {
    status.textContent = 'Füge Match Counter über Teilen zum Home-Bildschirm hinzu und öffne die Web-App dort.';
    button.disabled = true; return;
  }
  if(!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window) || !window.isSecureContext) {
    status.textContent = 'Dieses Gerät unterstützt Web-Push hier nicht.';
    button.disabled = true; return;
  }
  button.disabled = true;
  const ready = navigator.serviceWorker.register('./sw.js').then(async reg => {
    registration = reg;
    await navigator.serviceWorker.ready;
    subscription = await reg.pushManager.getSubscription();
    if (!subscription) {
      const response = await fetch(endpoint,{headers:authHeaders});
      if (!response.ok) throw new Error('Push-Server ist noch nicht eingerichtet.');
      publicKey = (await response.json()).publicKey;
      if (!publicKey) throw new Error('Push-Server ist noch nicht eingerichtet.');
    }
    show(); button.disabled = false;
  }).catch(error => {status.textContent=error.message || 'Service Worker konnte nicht gestartet werden.';});
  button.addEventListener('click', async () => {
    button.disabled = true;
    try {
      if(subscription) {
        await send('unsubscribe',subscription);
        await subscription.unsubscribe(); subscription=null; show(); return;
      }
      // Permission must be requested directly from the user gesture on iOS.
      const permission = await Notification.requestPermission();
      if(permission !== 'granted') throw new Error('Bitte erlaube Mitteilungen in den Geräteeinstellungen.');
      const raw = atob((publicKey+'='.repeat((4-publicKey.length%4)%4)).replace(/-/g,'+').replace(/_/g,'/'));
      const key = Uint8Array.from(raw,c=>c.charCodeAt(0));
      const sub = await registration.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:key});
      try { await send('subscribe',sub); } catch(error) { await sub.unsubscribe(); throw error; }
      subscription=sub; show();
    } catch(error) {status.textContent=error.message || 'Aktivierung fehlgeschlagen.';}
    finally {button.disabled=false;}
  });
})();
