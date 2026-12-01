# Release check: build DEV hai ya LIVE?

Build DEV ho ya LIVE, ye aapki marzi hai. Bas upload ya share karne se pehle **verify** zaroor chalayen, taake pata ho ke build kaun si env par hai.

| Env  | `.env` kaise lagayen  | API                             | OTA channel   |
|------|-----------------------|---------------------------------|---------------|
| LIVE | `cp .env.prod .env`   | `https://getfreshpass.com/`     | `production`  |
| DEV  | `cp .env.dev .env`    | `https://dev.getfreshpass.com/` | `development` |

---

## ✅ Har build se pehle (APK / AAB / Xcode Archive): ye 8 baatein

1. **Env choose karein:** LIVE = `cp .env.prod .env`, DEV = `cp .env.dev .env`. Build script shuru mein `🟢 LIVE` / `🧪 DEV` batata hai. Galat ho to **Ctrl+C**.
2. **Metro cache:** store builds (APK / AAB / Xcode Archive) bundle banate waqt Metro cache khud reset karte hain (`--reset-cache`), to un mein purane cache ka masla nahi aata. Ye masla sirf **OTA** mein aaya tha (1 Dec 2026), aur `update:*` script ab cache saaf karta hai. Phir bhi aadha dev / aadha live bundle bana to `verify` ❌ deta hai.
3. **Code saaf ho.** Build mein folder ka **poora** maujooda code jata hai, commit na hua kaam bhi. `git status` dekh lein.
4. **Version sirf `app.json` mein badlein**, kabhi haath se `build.gradle` ya Xcode mein nahi. Scripts wahan khud likhte hain.
   - `"version"` = phone/store par dikhne wala naam **aur** OTA version (dono ek hi cheez).
   - `android.versionCode` aur `ios.buildNumber` har upload par **+1** (store purana number dobara nahi leta).
5. **Version kitna rakhein (abhi ke liye zaroori):**
   - Play par abhi naam **1.1.3** hai (haath se likha gaya tha), lekin `app.json` mein **1.1.2** hai.
   - Agla store build `app.json` ka version use karega. 1.1.2 rehne diya to Android par naam **1.1.3 se ghat kar 1.1.2** ho jayega, aur force update (`min_version_android`) gadbad karega.
   - Isliye **agla store build `1.1.4` (ya upar)** se banayein, Android aur iOS dono ke liye.
   - Naya version = naya OTA version. Us ke baad purane 1.1.2 builds ko OTA bhejna ho to neeche "Version ke rules" dekhein.
6. **Build banayein:**
   - Android: `npm run android:release:aab` (Play) / `npm run android:release:apk` (testers)
   - iOS: `npm run ios:sync`, phir Xcode → Product → Archive
7. **Upload / share se pehle verify:** `npm run android:verify` / `npm run ios:verify`. Ye dekhein:
   - `🟢 LIVE` ya `🧪 DEV`: wahi jo aap chahte the
   - `OTA channel`: LIVE = `production`, DEV = `development`
   - `📲 OTA version`: jo build ke andar hai, aur ✅ `app.json now` match
   - aakhir mein `✅ JS and native config match`. Koi bhi `❌` ho to **upload / share na karein**.
8. **Upload ke baad:**
   - AAB/APK ki copy Desktop par rakh lein. Env badalne par `prebuild --clean` `android/` delete kar deta hai.
   - iOS archive **verify se pehle** delete na karein.
   - Force update tabhi on karein jab store par naya version dikh raha ho. `min_version_android` / `min_version_ios` kabhi store wale naye version se **zyada** na rakhein, warna users phans jayenge.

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

   📲 OTA for this build (after it is on Play / App Store / TestFlight / shared):
      Channel        production
      OTA version    1.1.2
      Send with      npm run update:prod -- "message"
      app.json must  "version": "1.1.2" when you send the OTA
      app.json now   "1.1.2" ✅ an OTA sent now reaches this build

✅ JS and native config match
```

⚠️ Env badalne par script `prebuild --clean` chalata hai, jo **poora `android/` folder delete** kar deta hai. Is mein pichla AAB/APK bhi shamil hai. Agar pichla build abhi chahiye to pehle use Desktop par copy kar lein.

---

## iOS (Xcode Archive)

```bash
cp .env.prod .env      # LIVE ke liye  (DEV ke liye: cp .env.dev .env)
npm run ios:sync       # version sync + Metro cache saaf + agar ios/ doosri env ka ho to khud prebuild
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

   📲 OTA for this build (after it is on Play / App Store / TestFlight / shared):
      Channel        production
      OTA version    1.1.2
      Send with      npm run update:prod -- "message"
      app.json must  "version": "1.1.2" when you send the OTA
      app.json now   "1.1.2" ✅ an OTA sent now reaches this build

✅ JS and native config match — OK to upload
```

`ios:verify` Xcode ke Archives folder se sabse naya FreshPass archive parhta hai. Agar upload ke baad archive delete kar dete ho, to ise **upload se pehle** chalayen.

---

## ❌ aaye to?

`JS is LIVE but OTA channel is "development"` (ya iska ulta) ka matlab hai ke JS ek env ka hai aur native config doosri env ki. 26 Nov 2026 ko live Android 128 mein yahi hua tha. **Upload na karein.**

- Android: `npm run android:release:aab` (ya `:apk`) dobara chalayen.
- iOS: `npm run ios:sync` chalayen, phir dobara Archive karein.

`DEV build but JS bundle also contains https://ai.getfreshpass.com/` (half live) ka matlab hai ke bundle purane Metro cache se aadha live aur aadha dev bana. **Share / upload na karein.** Build dobara banayein (`android:release:*`, ya `ios:sync` + Archive). OTA mein aaye to `update:*` dobara chalayein.

`OTA channel null` aaye to iska matlab hai ke script build ke andar channel parh hi nahi saka. 30 Nov 2026 ko iOS par yahi hua tha. Archive bilkul theek tha, galti script ki thi: Xcode `Expo.plist` ko binary format mein save karta hai. Ye fix ho chuka hai. Ab bhi `null` aaye to **upload na karein**, pehle check karwayen.

---

## OTA update (EAS Update): naya build banaye baghair fix bhejna

### OTA kya hai

App ke do hisse hain:
- **Native hissa:** packages, permissions, icon, splash, **OTA channel** aur **OTA version**. Ye sirf naye store build se badalta hai.
- **JS hissa:** saari screens, logic, text, styles. Ye OTA se badal sakta hai.

Har dafa app khulti hai to Expo server se poochti hai: *"Mera channel X hai, OTA version Y hai, kuch naya hai?"*
Update tab milta hai jab **channel bhi match ho aur OTA version bhi**.

| Command | Channel | Bundle kis env se | Kis ko milta hai |
|---|---|---|---|
| `npm run update:prod` | `production` | `.env.prod` (live API) | live builds (Play Store, App Store) |
| `npm run update:dev` | `development` | `.env.dev` (dev API) | dev APKs, TestFlight dev builds |

- **Channel** build bante waqt `.env` se andar likha jata hai: `.env` live ho to `production`, dev ho to `development`. Isi liye live build kabhi dev update nahi leta, aur dev build kabhi live update nahi leta.
- **OTA version** = build bante waqt `app.json` ka `"version"`. Store par dikhne wala naam (jaise Play par `1.1.3`) is se alag ho sakta hai, OTA ke liye sirf andar wala OTA version matter karta hai.

OTA se **nahi** jaata (naya store build chahiye): naya npm package jis mein native code ho, permissions, `app.json` ki native settings, icon, splash, version change.

### ⚠️ 1 Dec 2026 ka incident, aur ab safety kya hai

**Kya hua:** `npm run update:prod` chalaya, lekin Google Play wali live app (1.1.3) dev API ka data dikhane lagi.

**Wajah:** `EXPO_PUBLIC_...` values (API URL waghera) bundle bante waqt code mein seedhi likh di jaati hain. Metro har file ka tayyar version cache mein rakhta hai. Local Metro dev `.env` ke saath chal chuka tha, to `eas update` ne woh dev cache dobara use kar liya. `.env.prod` set thi, phir bhi bundle dev bana.

**Theek kaise hua:** 4 minute mein `roll-back-to-embedded` bheja (neeche command hai), phir naye script se keyboard fix dobara live bheja.

**Ab safety (`scripts/ota-update.js`):**
1. Har dafa Metro cache saaf karke naya bundle banata hai (`expo export --clear`). Output mein `Bundler cache is empty, rebuilding` dikhta hai. Is mein kuch minute lagte hain.
2. Android + iOS dono bundle khol kar check karta hai ke andar sahi API hai. **Live ke liye koi `dev.` URL mila to publish nahi karta.**
3. Sirf wahi check kiya hua bundle publish karta hai (`--skip-bundler`).
4. API `.env.dev` / `.env.prod` se leta hai. Aapki local `.env` (dev ya live) ka koi asar nahi.

⛔ **Kabhi na chalayen:** seedha `eas update ...`, ya `--environment production` wali koi command. In mein ye safety nahi hai, aur EAS ke "production" environment mein dev ke URLs pade hain.

### Commands

```bash
eas whoami                                        # Expo login check (nahi to: eas login)

OTA_DRY_RUN=1 npm run update:prod -- "test"       # sirf bundle bana kar check, publish NAHI
npm run update:dev  -- "kya change hua"           # dev builds ko bhejna
npm run update:prod -- "kya change hua"           # live builds ko bhejna

npm run android:verify                            # android/ mein pade AAB/APK ka env + channel + OTA version
npm run android:verify -- ~/Downloads/app.apk     # kisi khaas APK/AAB ka
npm run ios:verify                                # sabse naye Xcode archive ka (upload se pehle)

eas update:list --branch production               # live par bheje gaye updates
eas update:list --branch development              # dev par bheje gaye updates
```

`verify` ka output aisa hota hai. **📲 wala hissa** batata hai ke ye build store / TestFlight / client ke paas jaane ke baad kaunsa OTA lega:
- **Send with:** kaunsi command (`update:prod` = live, `update:dev` = dev).
- **app.json must:** OTA bhejte waqt `app.json` ka `"version"` kya hona chahiye.
- **app.json now:** abhi `app.json` mein kya hai. ✅ = abhi OTA bhejoge to is build ko milega. ⚠️ = nahi milega, pehle version theek karein.

```
🟢 This is a LIVE (prod) build        ← ya 🧪 DEV build
   API         https://getfreshpass.com/
   OTA channel production

   📲 OTA for this build (after it is on Play / App Store / TestFlight / shared):
      Channel        production
      OTA version    1.1.2
      Send with      npm run update:prod -- "message"
      app.json must  "version": "1.1.2" when you send the OTA
      app.json now   "1.1.2" ✅ an OTA sent now reaches this build

   ✅ JS and native config match
```

### OTA bhejne ka tareeqa (step by step)

1. **Code saaf ho.** OTA mein folder ka **poora** maujooda JS jata hai, commit na hua kaam bhi. `git status` saaf ho aur branch par sirf wahi code ho jo live jana hai.
2. **Version check.** `app.json` ka `"version"` = live build ka OTA version ho (`npm run android:verify` se dekhein). Abhi dono `1.1.2` hain.
3. **Pehle dev:** `npm run update:dev -- "..."`
   - Pehli line `🚀 OTA → development channel | ... | API https://dev.getfreshpass.com/` ho.
   - `✅ android bundle uses https://dev.getfreshpass.com/` aur `✅ ios ...` aayein.
   - Dev APK / TestFlight par app 2 dafa band karke kholein aur fix check karein.
4. **Phir live (chahein to pehle `OTA_DRY_RUN=1` ke saath):** `npm run update:prod -- "..."`
   - Pehli line `🚀 OTA → production channel | app version 1.1.2 | API https://getfreshpass.com/` ho.
   - `✅ android bundle uses https://getfreshpass.com/` aur `✅ ios bundle uses https://getfreshpass.com/` aayein.
   - Kuch aur dikhe ya `❌` aaye to **ruk jayen** (Ctrl+C), publish na karein.
5. **Live check:** Play / App Store wali app 2 dafa band karke kholein. Fix aaya ho aur data **live** wala ho.

### Update phone par kab lagta hai

- App kholne par update peeche download hota hai, aur **agli dafa** kholne par lagta hai (`fallbackToCacheTimeout: 0`, app intezar nahi karti).
- **Uninstall + reinstall** ke baad bhi milta hai: pehli dafa store wala code chalta hai, doosri dafa latest OTA.
- Test karte waqt: app kholein, kuch second rukein (internet on), poori tarah band karein, dobara kholein.

### Version ke rules (yahan panga hota hai)

1. **`app.json` ka version badla, naya build nahi banaya** (jaise 1.1.2 → 1.1.3): agla OTA "1.1.3" ke liye jayega, aur live 1.1.2 builds ko **nahi milega**. Koi error nahi aata, update bas pahunchta nahi.
2. **Naya build version badha kar banaya** (jaise 1.1.4): naye OTA sirf 1.1.4 walon ko milenge. Purane 1.1.2 users ke liye: `app.json` kuch der ke liye `1.1.2` karein → `update:prod` → wapas `1.1.4`.
3. **Store naam aur `app.json` alag:** abhi Play par naam `1.1.3` hai (`build.gradle` mein haath se likha), lekin andar OTA version `1.1.2` hai. `app.json` ko 1.1.3 **na karein**, warna live Android ko OTA nahi milega. Agle release se version sirf `app.json` mein badlein. `android:release:aab` wahi naam `build.gradle` mein daal deta hai.
4. **Purane 1.1.1 builds** (iPhone + Android 128) galti se `development` channel sunte hain. `app.json` kabhi `1.1.1` karke `update:dev` chalaya to woh live users tak pahunchega. 1.1.2+ par ye khatra nahi.

**Abhi (1 Dec 2026) ki halat:**

| Build | Mode | Channel | OTA version |
|---|---|---|---|
| Google Play 1.1.3 (130) | LIVE | production | 1.1.2 |
| iOS 130 (App Store) | LIVE | production | 1.1.2 |
| iOS 129 (TestFlight) | DEV | development | 1.1.2 |
| Dev APK (client) | DEV | development | 1.1.2 |

### Galat update chala gaya to? (rollback)

**Sabse tez aur safe:** phones ko build ke andar wale JS par wapas bhej dein:

```bash
eas update:roll-back-to-embedded --channel production --runtime-version 1.1.2 --platform all --message "Rollback"
```

- `--runtime-version` = jis OTA version ke users ko wapas lana hai (abhi `1.1.2`).
- Dev ke liye `--channel development`.
- Phone agli dafa app kholne par rollback leta hai, aur us se agli dafa store wala code chalata hai.

Ya pichla theek OTA dobara bhejein:

```bash
eas update:list --branch production     # update group IDs dekhein
eas update:republish --group <ID>       # pichla theek update dobara
```

---


## Force update (Firebase Remote Config)

- **Live:** `force_update_android` = `true` aur `min_version_android` = naya version. iOS ke liye `force_update_ios` aur `min_version_ios`.
  Pehle tasalli kar lein ke Play Store / App Store par naya version dikh raha hai, phir on karein.
- **Dev builds** (dev API) par force update kabhi nahi aata.
  Screen test karni ho to `force_update_dev_test` = `true` karke publish karein. Test ke baad wapas `false` kar dein.
