# Release check: build DEV hai ya LIVE?

Build DEV ho ya LIVE, ye aapki marzi hai. Bas upload ya share karne se pehle **verify** zaroor chalayen, taake pata ho ke build kaun si env par hai.

| Env  | `.env` kaise lagayen  | API                             | OTA channel   |
|------|-----------------------|---------------------------------|---------------|
| LIVE | `cp .env.prod .env`   | `https://getfreshpass.com/`     | `production`  |
| DEV  | `cp .env.dev .env`    | `https://dev.getfreshpass.com/` | `development` |

---

## Android (AAB / APK)

```bash
cp .env.prod .env              # LIVE ke liye  (DEV ke liye: cp .env.dev .env)
npm run android:release:aab    # Play Store ke liye
# ya
npm run android:release:apk    # testers ko dene ke liye
```

Build script khud ye kaam karta hai:
- Shuru mein batata hai `🟢 LIVE (prod) build` ya `🧪 DEV build`. Galat dikhe to **Ctrl+C** dabayen aur `.env` theek karein.
- Agar `android/` doosri env ka bana ho to khud `prebuild --clean` chalata hai.
- Purana JS bundle, purana APK/AAB aur Metro cache delete karke sab naya banata hai.
- Aakhir mein APK/AAB khol kar API check karta hai. Galat ho to `❌ Do NOT upload` aata hai.

**Verify (kisi bhi waqt, upload ya share se pehle):**

```bash
npm run android:verify
```

`android/` mein jo release **AAB aur APK dono** pare hain, dono check karta hai. Jo bana hi nahi wo `➖ not built` dikhata hai. Sirf ek khaas file check karni ho:

```bash
npm run android:verify -- ~/Desktop/FreshPass-129.aab
```

Aisa dikhega:

```
🟢 This is a LIVE (prod) build        ← ya 🧪 This is a DEV build
   API         https://getfreshpass.com/
   OTA channel production

✅ JS and native config match
```

⚠️ Env badalne par script `prebuild --clean` chalata hai, jo **poora `android/` folder delete** kar deta hai. Is mein pichla AAB/APK bhi shamil hai. Agar pichla build abhi chahiye to pehle use Desktop par copy kar lein.

---

## iOS (Xcode Archive)

```bash
cp .env.prod .env      # LIVE ke liye  (DEV ke liye: cp .env.dev .env)
npm run ios:sync       # version sync + agar ios/ doosri env ka ho to khud prebuild
```

Phir Xcode mein **Product → Archive** karein. Archive banne ke baad, **upload se pehle**:

```bash
npm run ios:verify
```

Aisa dikhega:

```
🟢 This archive is a LIVE (prod) build    ← ya 🧪 This archive is a DEV build
   API         https://getfreshpass.com/
   OTA channel production

✅ JS and native config match — OK to upload
```

`ios:verify` Xcode ke Archives folder se sabse naya FreshPass archive parhta hai. Agar upload ke baad archive delete kar dete ho, to ise **upload se pehle** chalayen.

---

## ❌ aaye to?

`JS is LIVE but OTA channel is "development"` (ya iska ulta) ka matlab hai ke JS ek env ka hai aur native config doosri env ki. 26 Nov 2026 ko live Android 128 mein yahi hua tha. **Upload na karein.**

- Android: `npm run android:release:aab` (ya `:apk`) dobara chalayen.
- iOS: `npm run ios:sync` chalayen, phir dobara Archive karein.

`OTA channel null` aaye to iska matlab hai ke script build ke andar channel parh hi nahi saka. 30 Nov 2026 ko iOS par yahi hua tha. Archive bilkul theek tha, galti script ki thi: Xcode `Expo.plist` ko binary format mein save karta hai. Ye fix ho chuka hai. Ab bhi `null` aaye to **upload na karein**, pehle check karwayen.

---

## OTA update (EAS Update): naya build banaye baghair fix bhejna

OTA sirf **JS/TS changes** bhejta hai (screens, logic, text, styles). Ye cheezen OTA se **nahi** jaati, inke liye naya store build chahiye:
- naya npm package jis mein native code ho
- permissions, `app.json` ki native settings, icon, splash
- version change

**Pehle login check karein:**

```bash
eas whoami        # login nahi to: eas login
```

**Dev builds ko bhejna:**

```bash
npm run update:dev -- "kya change hua"
```

**Live (production) builds ko bhejna:**

```bash
npm run update:prod -- "kya change hua"
```

Script khud `.env.dev` / `.env.prod` parhta hai, aapka `.env` nahi chhedta. API galat ho to publish nahi karta.

⛔ Seedha `eas update` ya `--environment production` **kabhi na chalayen**. EAS ke "production" environment mein dev ke URLs pade hain, aur live users ko dev API chali jayegi.

### Bhejne se pehle dhyan rakhein

1. **Sahi code se bhejein.** OTA mein aapke folder ka **poora maujooda JS** jata hai, sirf ek fix nahi. Commit na hua kaam aur branch ke adhoore features bhi saath chale jaate hain. Live ke liye us branch se bhejein jis mein sirf live wala code + fix ho, aur `git status` saaf ho.
2. **Version match hona chahiye.** Update sirf un builds ko milta hai jin ka version `app.json` ke `version` ke barabar ho. Misaal: `app.json` mein `1.1.2` hai to sirf 1.1.2 wale phones ko milega, 1.1.1 walon ko nahi. Naye build ke liye version badha diya ho to update sirf us naye version ko jayega, jo abhi store par nahi hai.
3. **Pehle dev, phir live.** Pehle `update:dev`, dev build par app 2 dafa band karke kholein aur fix check karein. Theek ho to `update:prod`.
4. **Update doosri dafa app kholne par lagta hai.** Pehli dafa kholne par download hota hai, agli dafa kholne par lagta hai.
5. **Purane builds ka channel:** live **1.1.1** builds (iPhone + Android 128) galti se `development` channel sunte hain. Agar `app.json` kabhi wapas `1.1.1` kar ke `update:dev` chalaya to woh live users tak pahunch jayega. Version 1.1.2+ par ye khatra nahi.

### Galat update chala gaya to?

```bash
eas update:list                      # update group IDs dekhein
eas update:republish --group <ID>    # pichla theek update dobara bhej dein
```

---

## Force update (Firebase Remote Config)

- **Live:** `force_update_android` = `true` aur `min_version_android` = naya version. iOS ke liye `force_update_ios` aur `min_version_ios`.
  Pehle tasalli kar lein ke Play Store / App Store par naya version dikh raha hai, phir on karein.
- **Dev builds** (dev API) par force update kabhi nahi aata.
  Screen test karni ho to `force_update_dev_test` = `true` karke publish karein. Test ke baad wapas `false` kar dein.
