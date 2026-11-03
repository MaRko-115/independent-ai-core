package ai.independent.core

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Slider
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import ai.independent.core.runtime.DeviceSnapshot
import ai.independent.core.runtime.LocalTask
import ai.independent.core.runtime.RuntimeDeviceMonitor
import ai.independent.core.runtime.RuntimePolicy
import kotlin.math.roundToInt

class MainActivity : ComponentActivity() {
    private var deviceSnapshot by mutableStateOf<DeviceSnapshot?>(null)
    private var dashboardSettings by mutableStateOf(DashboardSettings())
    private lateinit var dashboardPreferences: DashboardPreferences

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        dashboardPreferences = DashboardPreferences(applicationContext)
        dashboardSettings = dashboardPreferences.load()
        refreshDeviceSnapshot()

        setContent {
            MaterialTheme {
                Surface(modifier = Modifier.fillMaxSize()) {
                    IndependentDashboard(
                        snapshot = deviceSnapshot,
                        settings = dashboardSettings,
                        onSettingsChanged = ::saveDashboardSettings,
                        onRefresh = ::refreshDeviceSnapshot
                    )
                }
            }
        }
    }

    override fun onResume() {
        super.onResume()
        refreshDeviceSnapshot()
    }

    private fun refreshDeviceSnapshot() {
        // One foreground snapshot only; no polling, service, or wake lock.
        deviceSnapshot = runCatching {
            RuntimeDeviceMonitor(applicationContext).snapshot()
        }.getOrNull()
    }

    private fun saveDashboardSettings(settings: DashboardSettings) {
        dashboardSettings = settings
        dashboardPreferences.save(settings)
    }
}

@androidx.compose.runtime.Composable
private fun IndependentDashboard(
    snapshot: DeviceSnapshot?,
    settings: DashboardSettings,
    onSettingsChanged: (DashboardSettings) -> Unit,
    onRefresh: () -> Unit
) {
    androidx.compose.runtime.CompositionLocalProvider(
        LocalLayoutDirection provides LayoutDirection.Rtl
    ) {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .verticalScroll(rememberScrollState())
                .padding(20.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp)
        ) {
            Text("لوحة التحكم", style = MaterialTheme.typography.headlineMedium)
            Text("Independent AI Core", style = MaterialTheme.typography.titleMedium)

            Card(modifier = Modifier.fillMaxWidth()) {
                Column(
                    modifier = Modifier.padding(16.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    Text("الاتصال والخصوصية", style = MaterialTheme.typography.titleLarge)
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text("وضع الإنترنت")
                            Text(
                                if (settings.onlineModeEnabled) "مفعّل كإعداد محفوظ" else "مغلق — الوضع المحلي",
                                style = MaterialTheme.typography.bodySmall
                            )
                        }
                        Switch(
                            checked = settings.onlineModeEnabled,
                            onCheckedChange = {
                                onSettingsChanged(settings.copy(onlineModeEnabled = it))
                            }
                        )
                    }
                    Text(
                        "هذا المفتاح يحفظ تفضيلك فقط. لا يوجد ناقل اتصال أو صلاحية إنترنت في هذه النسخة، لذلك لن ينشئ اتصالاً فعلياً.",
                        style = MaterialTheme.typography.bodySmall
                    )
                    Text("بيانات الهاتف: تتطلب موافقة منفصلة لكل طلب مستقبلاً.")
                    Text("المزامنة الخلفية والقياس عن بُعد: محظوران دائماً.")
                }
            }

            Card(modifier = Modifier.fillMaxWidth()) {
                Column(
                    modifier = Modifier.padding(16.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    Text("ميزانية البيانات", style = MaterialTheme.typography.titleLarge)
                    Text("حد الجلسة: ${settings.sessionBudgetMiB} MiB")
                    Slider(
                        value = settings.sessionBudgetMiB.toFloat(),
                        onValueChange = {
                            onSettingsChanged(settings.withSessionBudget(it.roundToInt()))
                        },
                        valueRange = DashboardSettings.MIN_SESSION_BUDGET_MIB.toFloat()..
                            DashboardSettings.MAX_SESSION_BUDGET_MIB.toFloat(),
                        steps = DashboardSettings.MAX_SESSION_BUDGET_MIB -
                            DashboardSettings.MIN_SESSION_BUDGET_MIB - 1
                    )
                    Text("يمكنك ضبط الحد بين 1 و20 MiB. لا يصبح الحد نافذاً على الشبكة حتى ربطه بناقل يراقب كل بايت.")
                }
            }

            Card(modifier = Modifier.fillMaxWidth()) {
                Column(
                    modifier = Modifier.padding(16.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    Text("حالة الجهاز", style = MaterialTheme.typography.titleLarge)
                    if (snapshot == null) {
                        Text("تعذر قراءة بيانات الموارد حالياً")
                    } else {
                        Text("الذاكرة المتاحة: ${snapshot.availableRamMb} MB")
                        Text("التخزين المتاح: ${snapshot.freeStorageMb} MB")
                        Text("البطارية: ${snapshot.batteryPercent}%")
                        Text("الشحن: ${if (snapshot.isCharging) "متصل" else "غير متصل"}")
                        Text("حرارة البطارية: ${snapshot.batteryTemperatureCelsius?.let { "%.1f".format(it) } ?: "غير متاحة"} °C")
                        Text("الحالة الحرارية: ${snapshot.thermalLevel.name}")
                        val indexing = RuntimePolicy.evaluate(LocalTask.LIGHT_INDEXING, snapshot)
                        val inference = RuntimePolicy.evaluate(
                            LocalTask.MODEL_INFERENCE,
                            snapshot,
                            modelBenchmarkPassed = false
                        )
                        Text("الفهرسة الخفيفة: ${if (indexing.allowed) "مسموحة وفق السياسة" else "متوقفة — ${indexing.reason}"}")
                        Text("تشغيل النموذج: متوقف — ${inference.reason}")
                    }
                    Button(onClick = onRefresh) {
                        Text("تحديث قراءة الجهاز")
                    }
                    Text(
                        "القراءة لحظية عند فتح الشاشة أو طلب التحديث؛ ليست ضماناً للسلامة تحت كل حمل.",
                        style = MaterialTheme.typography.bodySmall
                    )
                }
            }

            Card(modifier = Modifier.fillMaxWidth()) {
                Column(
                    modifier = Modifier.padding(16.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    Text("حالة النواة", style = MaterialTheme.typography.titleLarge)
                    Text("التشغيل المحلي: الواجهة والسياسات فقط حالياً.")
                    Text("محرك الاستدلال: غير مدمج.")
                    Text("اتصال الإنترنت: غير متاح في البناء الحالي.")
                    Text("تنزيل النماذج: مغلق.")
                }
            }
        }
    }
}
