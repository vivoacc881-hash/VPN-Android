package com.vpnandroid

import android.app.Activity
import android.graphics.Color
import android.graphics.Typeface
import android.os.Bundle
import android.view.Gravity
import android.view.ViewGroup
import android.widget.Button
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import kotlin.concurrent.thread

class MainActivity : Activity() {
    private lateinit var linkInput: EditText
    private lateinit var status: TextView
    private lateinit var result: TextView

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.statusBarColor = Color.rgb(13, 16, 23)
        window.navigationBarColor = Color.rgb(13, 16, 23)
        window.decorView.setBackgroundColor(Color.rgb(13, 16, 23))

        val page = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(22), dp(28), dp(22), dp(24))
            setBackgroundColor(Color.rgb(13, 16, 23))
        }
        val scroll = ScrollView(this).apply { addView(page) }

        page.addView(TextView(this).apply {
            text = "HAPP ON RUST"
            textSize = 25f
            setTextColor(Color.WHITE)
            typeface = Typeface.create("sans-serif", Typeface.BOLD)
        })
        page.addView(TextView(this).apply {
            text = "Xray engine · Rust native layer"
            textSize = 13f
            setTextColor(Color.rgb(145, 155, 172))
            setPadding(0, dp(5), 0, dp(22))
        })
        page.addView(TextView(this).apply {
            text = "VLESS-ссылка"
            textSize = 14f
            setTextColor(Color.rgb(225, 230, 240))
            setPadding(0, 0, 0, dp(8))
        })
        linkInput = EditText(this).apply {
            hint = "vless://…"
            setHintTextColor(Color.rgb(105, 115, 132))
            setTextColor(Color.WHITE)
            textSize = 14f
            setPadding(dp(14), dp(12), dp(14), dp(12))
            setBackgroundColor(Color.rgb(27, 33, 44))
            minLines = 3
            gravity = Gravity.TOP
        }
        page.addView(linkInput, LinearLayout.LayoutParams(-1, dp(112)))

        val parseButton = actionButton("Проверить ссылку")
        page.addView(parseButton, buttonParams())
        val convertButton = actionButton("Преобразовать через Xray")
        page.addView(convertButton, buttonParams())

        status = TextView(this).apply {
            text = "Готово к импорту"
            textSize = 14f
            setTextColor(Color.rgb(110, 190, 150))
            setPadding(0, dp(18), 0, dp(8))
        }
        page.addView(status)
        result = TextView(this).apply {
            text = "Здесь появится результат проверки или ответ Xray."
            textSize = 12f
            setTextColor(Color.rgb(180, 190, 205))
            setPadding(dp(14), dp(14), dp(14), dp(14))
            setBackgroundColor(Color.rgb(23, 28, 38))
        }
        page.addView(result, LinearLayout.LayoutParams(-1, ViewGroup.LayoutParams.WRAP_CONTENT))
        page.addView(TextView(this).apply {
            text = "Важно: импорт и преобразование VLESS уже подключаются к libXray. Полноценный VPN-туннель и системный VPNService — следующий этап разработки."
            textSize = 12f
            setTextColor(Color.rgb(220, 170, 95))
            setPadding(0, dp(18), 0, 0)
        })

        parseButton.setOnClickListener {
            val link = linkInput.text.toString().trim()
            if (link.isEmpty()) {
                status.text = "Вставь VLESS-ссылку"
                return@setOnClickListener
            }
            status.text = "Проверяю через Rust…"
            result.text = runCatching { NativeCore.parseVless(link) }
                .getOrElse { "Ошибка Rust JNI: ${it.message}" }
        }
        convertButton.setOnClickListener {
            val link = linkInput.text.toString().trim()
            if (!link.startsWith("vless://", ignoreCase = true)) {
                status.text = "Нужна ссылка vless://"
                return@setOnClickListener
            }
            status.text = "Xray обрабатывает ссылку…"
            convertButton.isEnabled = false
            thread {
                val converted = runCatching { XrayBridge.convertShareLink(link) }
                runOnUiThread {
                    convertButton.isEnabled = true
                    if (converted.isSuccess) {
                        status.text = "Ссылка обработана libXray"
                        result.text = converted.getOrNull()
                    } else {
                        status.text = "Не удалось обработать ссылку"
                        result.text = converted.exceptionOrNull()?.let { it.message ?: it.toString() }
                    }
                }
            }
        }
        setContentView(scroll)
    }

    private fun actionButton(label: String) = Button(this).apply {
        text = label
        isAllCaps = false
        textSize = 14f
        setTextColor(Color.WHITE)
        setBackgroundColor(Color.rgb(48, 105, 235))
    }

    private fun buttonParams() = LinearLayout.LayoutParams(-1, dp(50)).apply {
        topMargin = dp(12)
    }

    private fun dp(value: Int): Int = (value * resources.displayMetrics.density).toInt()
}
