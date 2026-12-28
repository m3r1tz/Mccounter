# Android-Push einrichten

Die Android-App ist für Firebase Cloud Messaging vorbereitet. Für einen funktionierenden Build fehlen die projektspezifischen Firebase-Dateien.

1. In der Firebase Console ein Projekt erstellen und eine Android-App mit Paketname `de.mccounter.app` hinzufügen. `google-services.json` herunterladen und in `MatchCounterAndroid/app/` ablegen.
2. In Firebase Cloud Messaging aktivieren. Für den Server einen Dienstkonto-Schlüssel mit FCM-Sendeberechtigung erstellen. Die JSON-Datei als geheimen Supabase Edge-Function-Secret `FCM_SERVICE_ACCOUNT` hinterlegen. Niemals in Git einchecken.
3. `supabase-push-android.sql` im Supabase SQL Editor ausführen und die aktualisierte Function `match-push` aus `Final Release/supabase/functions/match-push/` deployen. Der bestehende Webhook wird weiterverwendet.
4. Eine neue APK bauen und mit demselben Schlüssel wie die bisherige APK signieren. Die App hat Versionscode 5. Nutzer installieren das Update und aktivieren Sieg-Benachrichtigungen in der App.

FCM benötigt auf üblichen Android-Geräten Google Play Services. Der Versand wurde ohne Firebase-Projekt noch nicht live getestet.
