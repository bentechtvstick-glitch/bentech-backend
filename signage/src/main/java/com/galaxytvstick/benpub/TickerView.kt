package com.galaxytvstick.benpub

import android.content.Context
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.Typeface
import android.os.SystemClock
import android.view.View

/** Bann tèks ki kouri san rete anba ekran an (tankou yon ticker chèn TV). */
class TickerView(context: Context) : View(context) {
    private val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = 0xFFFFFFFF.toInt(); typeface = Typeface.DEFAULT_BOLD }
    private var text = ""; private var gap = 0f; private var textW = 0f
    private var offset = 0f; private var last = 0L; private var pxPerSec = 120f

    fun set(t: String, speed: Int) {
        val s = "$t     •     "
        if (s == text && pxPerSec == speedPx(speed)) return
        text = s; pxPerSec = speedPx(speed); offset = width.toFloat(); measure(); invalidate()
    }
    private fun speedPx(speed: Int) = resources.displayMetrics.density * (30f + speed * 14f)
    private fun measure() { paint.textSize = height * 0.52f; textW = paint.measureText(text).coerceAtLeast(1f); gap = 0f }

    override fun onSizeChanged(w: Int, h: Int, ow: Int, oh: Int) { super.onSizeChanged(w, h, ow, oh); measure(); if (offset == 0f) offset = w.toFloat() }

    override fun onDraw(c: Canvas) {
        if (text.isEmpty()) return
        val now = SystemClock.uptimeMillis()
        if (last != 0L) offset -= pxPerSec * (now - last).coerceAtMost(100) / 1000f
        last = now
        if (offset < -textW) offset += textW
        val y = height / 2f - (paint.descent() + paint.ascent()) / 2f
        var x = offset
        while (x < width) { c.drawText(text, x, y, paint); x += textW }
        postInvalidateOnAnimation()
    }
}
