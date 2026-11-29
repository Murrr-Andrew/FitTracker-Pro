---
# gstack: design-md-format=spec
name: FitTracker
typography:
  display: { fontFamily: SF Pro, fontSize: 34px, fontWeight: 700 }
  title: { fontFamily: SF Pro, fontSize: 22px, fontWeight: 700 }
  body: { fontFamily: SF Pro, fontSize: 17px, fontWeight: 400 }
  label: { fontFamily: SF Pro, fontSize: 13px, fontFeature: tnum }
colors:
  accent: "#FF8A00"
  on-accent: "#1B0E00"
  accent-text-light: "#A04A00"
  accent-text-dark: "#FFA640"
  bg-light: "#F2F2F7"
  bg-dark: "#000000"
  card-light: "#FFFFFF"
  card-dark: "#1C1C1E"
spacing: { xs: 4px, sm: 8px, md: 16px, lg: 20px, xl: 32px }
rounded: { inner: 16px, card: 26px, sheet: 34px, full: 999px }
---

# Дизайн-система

## Overview
Личный план тренировок на телефоне, в зале, одной рукой. Ориентир — iOS 26 (Liquid Glass): контент спокойный,
стеклянные только элементы управления, которые плавают над ним (меню, шапка тренировки, таймер отдыха).

## Colors
Один акцент — оранжевый: главное действие, выбранное, движение в иллюстрациях. Текст на акценте тёмный. Красный —
только удаление. Тёмная тема — системная, иллюстрации инвертируются.

## Typography
Системный шрифт Apple. Крупный заголовок экрана 34, раздел 22, текст 17, подпись 13; 11 — только подписи меню.
Цифры табличные.

## Layout
Сетка 4 pt, поля 16, карточки 26, шторка 34. Зона нажатия от 44 × 44. Ширина 320 без горизонтальной прокрутки.

## Motion
150–280 мс, без пружин. При «Уменьшении движения» вместо GIF — кадр, переходы выключены; при «Уменьшении
прозрачности» стекло становится сплошным.

## Перенос в SwiftUI
| Здесь | В приложении |
|---|---|
| `.tabbar.glass` | `TabView` (стекло системное) |
| `.rest.glass`, `.wtop.glass` | `.glassEffect(.regular, in: .capsule)` |
| `dialog` | `.sheet` с `presentationDetents` |
| `.list` / `.item` | `List` / `Section` |
| `.btn.primary` | `.buttonStyle(.glassProminent).tint(.orange)` |
