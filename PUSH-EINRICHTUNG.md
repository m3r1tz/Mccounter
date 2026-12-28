# iOS-Push einrichten

Die Website benötigt HTTPS und eine zum Home-Bildschirm hinzugefügte Web-App auf iOS/iPadOS 16.4 oder neuer. Jeder Nutzer aktiviert Mitteilungen einmal über den Button und erlaubt sie im Systemdialog.

## Supabase

1. Im SQL Editor den Inhalt von `supabase-push.sql` ausführen. Die Tabellen `match_counter_state` und die bestehende Match-Counter-Datenbank müssen bereits vorhanden sein.
2. Auf deinem Rechner mit Node.js ein VAPID-Schlüsselpaar erzeugen: `npx web-push generate-vapid-keys`. Den privaten Schlüssel geheim halten und niemals in Git oder die Website einfügen. Zusätzlich ein langes zufälliges Webhook-Geheimnis erzeugen, etwa mit `openssl rand -hex 32`.
3. Im Supabase-Projekt unter Edge Functions → Secrets die Werte `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` (zum Beispiel `mailto:deine-kontaktadresse@example.com`) und `PUSH_WEBHOOK_SECRET` setzen. Die Supabase-Systemvariablen für URL und Service Role werden von der Edge Function bereitgestellt.
4. Supabase CLI installieren/anmelden und aus `Final Release` ausführen:

   `supabase functions deploy match-push --project-ref znmahkxcdtewgtyvzjcj`

   Die Gateway-Prüfung bleibt aktiviert. Der Endpunkt nimmt ausschließlich Apple-Push-Abonnements an. Der Versand erfordert zusätzlich das Webhook-Geheimnis.
5. Unter Database → Webhooks einen Webhook für **INSERT** auf `public.match_push_events` erstellen. HTTP POST an `https://znmahkxcdtewgtyvzjcj.supabase.co/functions/v1/match-push`. Header `Content-Type: application/json`, `apikey` und `Authorization: Bearer …` mit dem öffentlichen Publishable Key aus der Website-Konfiguration sowie `x-push-secret` mit demselben Wert wie `PUSH_WEBHOOK_SECRET` setzen. Den geheimen Wert nicht im Repository speichern.
6. Dateien aus `Final Release` auf GitHub Pages veröffentlichen, einschließlich `push.js` und `sw.js`. Die Supabase-Quell- und SQL-Dateien sind für die Server-Einrichtung gedacht.

## Test

Auf dem iPhone die Web-App vom Home-Bildschirm öffnen, Benachrichtigungen aktivieren und erlauben. Anschließend auf einem anderen Gerät einen Sieg eintragen oder ein Ticket bestätigen. Im System sollten Name und Sport erscheinen. Bei Problemen Webhook- und Edge-Function-Logs prüfen. Der Webhook hat keine garantierte automatische Wiederholung. Für einen fehlgeschlagenen Versand kann der Webhook erneut ausgelöst oder die Funktion mit dem geheimen Header und JSON `{"event_id": 123}` erneut aufgerufen werden. Bereits protokollierte Zustellungen werden übersprungen.

Die Datenbank speichert Push-Endpunkte und Schlüssel der Abonnements. Sie sind durch Row Level Security vor normalen Clients geschützt. Eine Abmeldung entfernt das Abonnement. Abgelaufene Endpunkte werden beim Versand entfernt.
