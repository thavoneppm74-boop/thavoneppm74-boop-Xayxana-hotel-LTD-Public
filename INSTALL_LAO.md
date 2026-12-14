# ຄູ່ມືຕິດຕັ້ງອັດຕະໂນມັດ & ສ້າງໄອຄ້ອນເທິງໜ້າຈໍ (Model App Hotel)

## 1. ວິທີຕິດຕັ້ງແບບອັດຕະໂນມັດໃນ 1 ຄລິກ (ໄດ້ລິ້ງຖາວອນຟຣີ + ໄອຄ້ອນໜ້າຈໍ Desktop & Taskbar)
ຫຼັງຈາກກົດ **Download** ແອບຈາກ Google AI Studio ແລ້ວແຕກຟາຍ ZIP ອອກ:
1. ຕິດຕັ້ງ [Node.js](https://nodejs.org/) (ເວີຊັນ 20 ຂຶ້ນໄປ) ໃສ່ຄອມພິວເຕີ (ຖ້າມີແລ້ວຂ້າມຂັ້ນຕອນນີ້).
2. ດັບເບີ້ນຄລິກຟາຍຕິດຕັ້ງອັດຕະໂນມັດໃນໂຟລເດີແອບ:
   - **Model App Hotel (`model-apps-all-hotel`) — Windows:** ດັບເບີ້ນຄລິກ `Install-Model-App-Hotel.bat` (ສ້າງໄອຄ້ອນຊື່ `Model App Hotel` ພ້ອມໂລໂກ້ໂຮງແຮມໃໝ່ທັງ Desktop & Taskbar)
   - **Model App Hotel (`model-apps-all-hotel`) — Mac (macOS):** ດັບເບີ້ນຄລິກ `Install-Model-App-Hotel.command`
3. ຕົວຕິດຕັ້ງຈະເຮັດທຸກຢ່າງໃຫ້ອັດຕະໂນມັດ:
   - ກວດສອບ **ລະຫັດລັບອະນຸຍາດຕິດຕັ້ງຈາກຜູ້ສ້າງ** (ເມື່ອເປີດລັອກປ້ອງກັນການລັກຕິດຕັ້ງ)
   - ບັນທຶກ ແລະ ກູ້ຄືນຄ່າຖານຂໍ້ມູນ (`firebase-applet-config.json` & `firebase.json`) ຂອງໂຄງການ `model-apps-all-hotel` (Owner: `designingwebappsalls@gmail.com`) ໄວ້ໃນເຄື່ອງອັດຕະໂນມັດ — ຄັ້ງທຳອິດຈະຖາມຄ່າ `apiKey` ແລະ `appId` ຈາກ Firebase Console ພຽງຄັ້ງດຽວແລ້ວຈື່ໄວ້ຕະຫຼອດ
   - ລັນ `npm install` → `npm run build`
   - ໃຫ້ທ່ານກົດເຂົ້າລະບົບ Google Account (`designingwebappsalls@gmail.com`) ຄັ້ງທຳອິດ
   - ອັບໂຫຼດທັງ **Firestore Rules (`firestore.rules`)** ແລະ **Web App (Hosting)** ຂຶ້ນ Firebase ອັດຕະໂນມັດ
   - **ສ້າງໄອຄ້ອນ `Model App Hotel` ເທິງໜ້າຈໍ Desktop & Start Menu ພ້ອມໄອຄ້ອນໂຮງແຮມໃໝ່!**
4. ຍາມໃດຢາກໃຊ້ງານ ພຽງແຕ່ **ດັບເບີ້ນຄລິກໄອຄ້ອນ `Model App Hotel`** ຈະເປີດເປັນໂປຣແກຣມແບບເຕັມຈໍທັນທີ ໂດຍບໍ່ມີຊ່ອງລິ້ງບລາວເຊີ້ (Address Bar) ກີດຂວາງ.
5. ນອກຈາກນີ້ ໃນໜ້າເວັບຍັງມີປຸ່ມ **ຕິດຕັ້ງແອບ** (PWA) ເພື່ອປັກໝຸດແອບລົງມືຖື Android / iPhone ຫຼື Chrome / Edge ໄດ້ອີກດ້ວຍ.

> **ໝາຍເຫດສຳຄັນ (Google Login):** ລິ້ງ `.firebaseapp.com` ຮອງຮັບ Google Sign-In ອັດຕະໂນມັດ. ຖ້າຕ້ອງການໃຊ້ລິ້ງ `.web.app`, ໃຫ້ກວດໃນ [Firebase Console](https://console.firebase.google.com/) → **Authentication** → **Settings** → **Authorized domains** ວ່າມີທັງ `.firebaseapp.com` ແລະ `.web.app`.

---

## 2. ກໍລະນີຕ້ອງການເຊື່ອມຕໍ່ຖານຂໍ້ມູນ Firebase ໂຄງການໃໝ່ (ທາງເລືອກເພີ່ມເຕີມ)
ຖ້າຕ້ອງການຍ້າຍໄປໃຊ້ໂຄງການ Firebase ໃໝ່:
1. ເປີດ Terminal ໃນໂຟລເດີແອບ ແລ້ວລັນ:
   ```bash
   npm run setup-db
   ```
2. ປ້ອນຂໍ້ມູນໂຄງການ Firebase ໃໝ່ຕາມຂັ້ນຕອນ ແລ້ວດັບເບີ້ນຄລິກ `Install-Model-App-Hotel.bat` (ຫຼື `.command`) ເພື່ອ Deploy ແລະ ສ້າງໄອຄ້ອນໜ້າຈໍໃໝ່ໄດ້ເລີຍ!
