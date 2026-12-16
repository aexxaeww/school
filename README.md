# ระบบจัดครูสอนแทน (GitHub Pages + Google Apps Script API)

ระบบบริหารจัดการตารางสอน การลางาน การจัดครูสอนแทน การแลกคาบสอน และเชื่อมต่อ LINE OA แบบไฮบริด

## โครงสร้างโปรเจกต์
- `index.html`, `css/styles.css`, `js/*.js` — หน้าเว็บ Frontend สำหรับโฮสต์บน **GitHub Pages**
- `รหัส.gs`, `QuickEditLeave.html`, `LeaveFormTemplate.html`, `appsscript.json` — Backend API & LINE OA Webhook บน **Google Apps Script**

## ขั้นตอนการติดตั้งและใช้งาน

### 1. ตั้งค่าฝั่ง Google Apps Script (Backend)
1. นำไฟล์ `รหัส.gs`, `QuickEditLeave.html`, `LeaveFormTemplate.html`, `appsscript.json` ไปใส่ในโปรเจกต์ Google Apps Script
2. ไปที่ **Project Settings > Script Properties** แล้วตั้งค่า:
   - `SPREADSHEET_ID` = ID ของ Google Sheet ฐานข้อมูล (แนะนำให้ตั้งตรงนี้แทนการฝังในโค้ด)
   - `LINE_CHANNEL_ACCESS_TOKEN` = Token ของ LINE Messaging API (สามารถตั้งจากหน้าเว็บหลัง Deploy ได้เช่นกัน)
3. กด **Deploy > New deployment > Web app**:
   - **Execute as:** Me
   - **Who has access:** Anyone (ทุกคน)
4. คัดลอก **Web app URL** (ลงท้ายด้วย `/exec`)

### 2. เชื่อมต่อหน้าเว็บ GitHub Pages (Frontend)
1. เปิดไฟล์ `js/config.js` แล้วใส่ Web app URL ที่ได้ลงใน `window.GAS_API_URL`:
   ```js
   window.GAS_API_URL = 'https://script.google.com/macros/s/YOUR_SCRIPT_ID/exec';
   ```
2. Push โค้ดขึ้น GitHub Repository แล้วเปิดใช้งาน **Settings > Pages > Deploy from a branch (`main` / `root`)**
3. นำลิงก์ GitHub Pages (เช่น `https://<username>.github.io/<repo>/`) ไปใส่ในหน้า **ตั้งค่าระบบ > ช่องทางเชื่อมต่อ LINE OA** เพื่อใช้เป็นปุ่มเปิดเว็บใน Rich Menu
