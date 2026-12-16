// Adapter จำลอง google.script.run สำหรับรันหน้าเว็บบน GitHub Pages (Static Hosting)
(function () {
    if (window.google && window.google.script && window.google.script.run) {
        return; // รันอยู่บน Google Apps Script โดยตรง ใช้ native ได้เลย
    }

    function getApiUrl() {
        const url = (window.GAS_API_URL || localStorage.getItem('GAS_API_URL') || '').trim();
        return url;
    }

    function createRunner(successHandler, failureHandler) {
        return new Proxy({}, {
            get(_, prop) {
                if (prop === 'withSuccessHandler') {
                    return (fn) => createRunner(fn, failureHandler);
                }
                if (prop === 'withFailureHandler') {
                    return (fn) => createRunner(successHandler, fn);
                }
                return function (...args) {
                    const apiUrl = getApiUrl();
                    if (!apiUrl) {
                        const err = new Error('ยังไม่ได้ตั้งค่า GAS_API_URL ในไฟล์ js/config.js (กรุณาใส่ URL ของ Google Apps Script /exec)');
                        if (failureHandler) failureHandler(err);
                        return;
                    }
                    fetch(apiUrl, {
                        method: 'POST',
                        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
                        body: JSON.stringify({ action: String(prop), args: args }),
                        redirect: 'follow'
                    })
                        .then(async (res) => {
                            const text = await res.text();
                            let data;
                            try {
                                data = JSON.parse(text);
                            } catch (e) {
                                throw new Error('เซิร์ฟเวอร์ตอบกลับไม่ใช่ JSON (ตรวจสอบสิทธิ์ Deploy ว่าตั้งเป็น "ทุกคน / Anyone" แล้ว)');
                            }
                            if (!data || data.ok !== true) {
                                throw new Error((data && data.error) || 'เกิดข้อผิดพลาดจาก API');
                            }
                            if (successHandler) successHandler(data.result);
                        })
                        .catch((err) => {
                            if (failureHandler) {
                                failureHandler(err);
                            } else {
                                console.error('GAS API Error:', err);
                            }
                        });
                };
            }
        });
    }

    window.google = window.google || {};
    window.google.script = window.google.script || {};
    Object.defineProperty(window.google.script, 'run', {
        get() {
            return createRunner(null, null);
        }
    });
})();
