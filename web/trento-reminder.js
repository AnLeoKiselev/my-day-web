// Script for the Scriptable app, name it «Trento Reminder». «Мой день» opens it with the time to leave.
const q = args.queryParameters, at = Number(q.at) * 1000;
const alert = new Alert();
if (!at || at < Date.now() || at > Date.now() + 86400000) {
  alert.title = 'Напоминание не поставлено';
  alert.message = 'Нажмите 🔔 на вкладке «Автобусы» ещё раз.';
} else {
  const ID = 'trento-leave';
  await Notification.removePendingNotificationRequests([ID]);
  const n = new Notification();
  n.identifier = ID;
  n.title = 'Пора выходить';
  n.body = String(q.text || 'Автобус скоро');
  n.sound = 'default';
  n.setTriggerDate(new Date(at));
  await n.schedule();
  alert.title = 'Напомню в ' + new Date(at).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' });
  alert.message = n.body;
}
alert.addAction('Хорошо');
await alert.present();
Script.complete();
