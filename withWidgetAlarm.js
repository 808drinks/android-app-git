const { withAndroidManifest, withMainActivity, withDangerousMod } = require('@expo/config-plugins');
const fs = require('fs');
const path = require('path');

const withWidgetAlarm = (config) => {
    config = withAndroidManifest(config, (config) => {
        const androidManifest = config.modResults.manifest;

        if (!androidManifest['uses-permission']) {
            androidManifest['uses-permission'] = [];
        }
        const perms = androidManifest['uses-permission'];
        if (!perms.some(p => p.$['android:name'] === 'android.permission.SCHEDULE_EXACT_ALARM')) {
            perms.push({ $: { 'android:name': 'android.permission.SCHEDULE_EXACT_ALARM' } });
        }
        if (!perms.some(p => p.$['android:name'] === 'android.permission.USE_EXACT_ALARM')) {
            perms.push({ $: { 'android:name': 'android.permission.USE_EXACT_ALARM' } });
        }

        const application = androidManifest.application[0];
        if (!application.receiver) {
            application.receiver = [];
        }
        const hasReceiver = application.receiver.some(r => r.$['android:name'] === '.WidgetAlarmReceiver');
        if (!hasReceiver) {
            application.receiver.push({
                $: {
                    'android:name': '.WidgetAlarmReceiver',
                    'android:exported': 'true'
                },
                'intent-filter': [{
                    action: [{ $: { 'android:name': 'android.intent.action.BOOT_COMPLETED' } }]
                }]
            });
        }

        return config;
    });

    config = withMainActivity(config, (config) => {
        let contents = config.modResults.contents;
        if (contents.includes('WidgetAlarmReceiver.scheduleNextAlarm')) {
            return config;
        }

        // Try to find the best place to inject the alarm schedule
        const patterns = [
            'super.onCreate(null)',
            'super.onCreate(savedInstanceState)'
        ];

        for (const pattern of patterns) {
            if (contents.includes(pattern)) {
                contents = contents.replace(pattern, `${pattern}\n    WidgetAlarmReceiver.scheduleNextAlarm(this)`);
                config.modResults.contents = contents;
                return config;
            }
        }
        
        return config;
    });

    config = withDangerousMod(config, [
        'android',
        async (config) => {
            const packageRoot = config.android.package.replace(/\./g, '/');
            const projectRoot = config.modRequest.platformProjectRoot;
            const receiverDir = path.join(projectRoot, 'app/src/main/java', packageRoot);
            const receiverPath = path.join(receiverDir, 'WidgetAlarmReceiver.kt');

            // Ensure directory exists
            if (!fs.existsSync(receiverDir)) {
                fs.mkdirSync(receiverDir, { recursive: true });
            }

            const receiverCode = `package ${config.android.package}

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.util.Log

class WidgetAlarmReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        Log.d("WidgetAlarmReceiver", "Alarm triggered for widget update")
        
        val rnIntent = Intent(context, Class.forName("com.reactnativeandroidwidget.ReactNativeWidgetReceiver"))
        rnIntent.action = "com.reactnativeandroidwidget.ACTION_UPDATE_WIDGET"
        context.sendBroadcast(rnIntent)

        scheduleNextAlarm(context)
    }

    companion object {
        fun scheduleNextAlarm(context: Context) {
            val alarmManager = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
            val intent = Intent(context, WidgetAlarmReceiver::class.java)
            
            val pendingIntent = PendingIntent.getBroadcast(
                context,
                0,
                intent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )

            try {
                alarmManager.setExactAndAllowWhileIdle(
                    AlarmManager.RTC_WAKEUP,
                    System.currentTimeMillis() + 300000,
                    pendingIntent
                )
                Log.d("WidgetAlarmReceiver", "Scheduled next widget alarm")
            } catch (e: SecurityException) {
                Log.e("WidgetAlarmReceiver", "Exact alarm permission missing", e)
            }
        }
    }
}
`;
            fs.writeFileSync(receiverPath, receiverCode);
            return config;
        },
    ]);

    return config;
};

module.exports = withWidgetAlarm;
