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
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent {
            MaterialTheme {
                Surface(modifier = Modifier.fillMaxSize()) {
                    StarterScreen()
                }
            }
        }
    }
}

@Composable
private fun StarterScreen() {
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
        Text(text = "وضع الشبكة: غير مستخدمة في هذه النسخة التأسيسية")
        Text(text = "التخزين المحلي: لم يُربط بعد")
        Text(text = "محرك النموذج: لم يُدمج أو يُختبر بعد")
        Text(
            text = "هذه شاشة تأسيسية للتحقق من بناء تطبيق Android. " +
                "لا تنفّذ استدلالاً ولا ترسل بيانات إلى الشبكة."
        )
    }
}
