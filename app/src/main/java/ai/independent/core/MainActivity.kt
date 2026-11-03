package ai.independent.core

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import ai.independent.core.runtime.DeviceSnapshot
import ai.independent.core.runtime.LocalTask
import ai.independent.core.runtime.RuntimeDeviceMonitor
import ai.independent.core.runtime.RuntimePolicy

class MainActivity : ComponentActivity() {
    private var deviceSnapshot by mutableStateOf<DeviceSnapshot?>(null)

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent {
            MaterialTheme {
                Surface(modifier = Modifier.fillMaxSize()) {
                    RuntimeStatusScreen(snapshot = deviceSnapshot)
                }
            }
        }
    }

    override fun onResume() {
        super.onResume()
        // One foreground snapshot on resume; no polling, service, or wake lock.
        deviceSnapshot = runCatching {
            RuntimeDeviceMonitor(applicationContext).snapshot()
        }.getOrNull()
    }
}

@androidx.compose.runtime.Composable
private fun RuntimeStatusScreen(snapshot: DeviceSnapshot?) {
    Column(
        modifier = Modifier
            .fillMaxSize()
            .padding(24.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        Text(
            text = "Independent AI Core",
            style = MaterialTheme.typography.headlineMedium
        )
        Text(
            text = "تشغيل محلي على الهاتف",
            style = MaterialTheme.typography.titleLarge
        )

        if (snapshot == null) {
            Text(text = "حالة الجهاز: تعذر قراءة بيانات الموارد حالياً")
        } else {
            Text(text = "الذاكرة المتاحة: ${snapshot.availableRamMb} MB")
            Text(text = "التخزين المتاح: ${snapshot.freeStorageMb} MB")
            Text(text = "البطارية: ${snapshot.batteryPercent}%")
            Text(text = "الشحن: ${if (snapshot.isCharging) "متصل" else "غير متصل"}")
            Text(text = "حرارة البطارية: ${snapshot.batteryTemperatureCelsius?.let { "${"%.1f".format(it)} °C" } ?: "غير متاحة"}")
            Text(text = "الحالة الحرارية: ${snapshot.thermalLevel.name}")

            val indexing = RuntimePolicy.evaluate(LocalTask.LIGHT_INDEXING, snapshot)
            val inference = RuntimePolicy.evaluate(
                LocalTask.MODEL_INFERENCE,
                snapshot,
                modelBenchmarkPassed = false
            )
            Text(text = "الفهرسة الخفيفة: ${if (indexing.allowed) "مسموحة وفق السياسة" else "متوقفة — ${indexing.reason}"}")
            Text(text = "تشغيل النموذج: متوقف — ${inference.reason}")
        }

        Text(text = "الشبكة: غير مستخدمة؛ لا توجد صلاحية INTERNET")
        Text(text = "لا يوجد استدلال أو تنزيل نماذج أو عمل خلفي في هذه النسخة.")
        Text(
            text = "تُحدّث قراءة الموارد عند فتح الشاشة أو العودة إليها فقط. " +
                "هذه قراءة لحظية وليست ضماناً لسلامة الجهاز تحت كل حمل."
        )
    }
}
