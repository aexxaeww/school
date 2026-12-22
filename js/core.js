// --- GLOBAL VARIABLES ---
    let appData = {};
    let currentUser = null;
    let currentRole = null;
    let scheduleEditMode = false;
    let reportCharts = {};
    let listManagementState = {
        users: { searchTerm: '', currentPage: 1, perPage: 10000, filterLA: '' },
        subjects: { searchTerm: '', currentPage: 1, perPage: 10, filterLA: '', filterLevel: '' },
        classrooms: { searchTerm: '', currentPage: 1, perPage: 10, filterTeacher: '' },
        learningAreas: { currentPage: 1, perPage: 10 },
        substitutions: { currentPage: 1, perPage: 10, filterDate: '', filterAbsent: '', filterSub: '' }
    };

    // รายการระดับชั้นมาตรฐาน ใช้ร่วมกันทั้งฟิลด์ "ระดับชั้นที่สอน" ของครู และ "ระดับชั้น" ของวิชา
    // เพื่อให้ค่าตรงกันแบบ exact match เวลาระบบจัดสอนแทนพยายามจับคู่ครูกับคาบเรียน
    const STANDARD_GRADE_LEVELS = ['อนุบาล 1', 'อนุบาล 2', 'อนุบาล 3', 'ป.1', 'ป.2', 'ป.3', 'ป.4', 'ป.5', 'ป.6', 'ม.1', 'ม.2', 'ม.3', 'ม.4', 'ม.5', 'ม.6'];

    const listManagementConfig = {
        users: {
            title: "จัดการผู้ใช้", dataKey: "users",
            headers: ["ชื่อผู้ใช้", "ชื่อ-นามสกุล", "อีเมล", "กลุ่มสาระฯ หลัก", "บทบาท", "การกระทำ"],
            fields: [
                { id: 'username', label: 'ชื่อผู้ใช้ (Username)', type: 'text', required: true },
                { id: 'displayName', label: 'ชื่อที่แสดง (ชื่อ-นามสกุล)', type: 'text', required: true },
                { id: 'email', label: 'อีเมล', type: 'email', required: false },
                { id: 'password', label: 'รหัสผ่าน', type: 'password', placeholder: 'เว้นว่างไว้หากไม่ต้องการเปลี่ยน' },
                { id: 'role', label: 'บทบาท', type: 'select', required: true, options: [{ value: 'teacher', text: 'ครูผู้สอน' }, { value: 'academic_head', text: 'หัวหน้าวิชาการ' }, { value: 'personnel_head', text: 'หัวหน้าบุคลากร' }, { value: 'executive', text: 'ผู้บริหาร' }, { value: 'admin', text: 'ผู้ดูแลระบบ' }] },
                { id: 'primaryLearningAreaId', label: 'กลุ่มสาระฯ หลัก', type: 'select', required: false, options: [], forRole: 'teacher' },
                { id: 'gradeLevels', label: 'ระดับชั้นที่สอน', type: 'checkboxgroup', required: false, options: [], forRole: 'teacher' },
                { id: 'shopDutyDays', label: 'วันเวรขายของประจำวัน', type: 'checkboxgroup', required: false, options: [{ value: 'MON', text: 'จันทร์' }, { value: 'TUE', text: 'อังคาร' }, { value: 'WED', text: 'พุธ' }, { value: 'THU', text: 'พฤหัสบดี' }, { value: 'FRI', text: 'ศุกร์' }], forRole: 'teacher' }
            ],
            renderRow: (item) => {
                const teacher = appData.teachers.find(t => t.id === item.teacherId);
                const displayName = item.displayName || '-';
                const roleName = getRoleDisplayName(item.role);
                let learningAreaName = '-';
                if (teacher && teacher.primaryLearningAreaId) {
                    const la = appData.learningAreas.find(l => l.id === teacher.primaryLearningAreaId);
                    learningAreaName = la ? la.name : '-';
                }
                return `<td class="py-3 px-4 text-left whitespace-nowrap">${item.username}</td><td class="py-3 px-4 text-left">${displayName}</td><td class="py-3 px-4 text-left">${item.email || '-'}</td><td class="py-3 px-4 text-left">${learningAreaName}</td><td class="py-3 px-4 text-left">${roleName}</td>`;
            }
        },
        learningAreas: {
            title: "จัดการกลุ่มสาระฯ", dataKey: "learningAreas",
            headers: ["ชื่อกลุ่มสาระการเรียนรู้", "จำนวนครู", "การกระทำ"],
            fields: [{ id: 'name', label: 'ชื่อกลุ่มสาระฯ', type: 'text', required: true }],
            renderRow: (item) => {
                const teacherCount = appData.teachers.filter(t => t.primaryLearningAreaId === item.id).length;
                return `<td class="py-3 px-4 text-left">${item.name}</td><td class="py-3 px-4 text-center">${teacherCount}</td>`;
            }
        },
        subjects: {
            title: "จัดการข้อมูลวิชา", dataKey: "subjects",
            headers: ["รหัสวิชา", "ชื่อวิชา", "กลุ่มสาระฯ", "ระดับชั้น", "การกระทำ"],
            fields: [
                { id: 'code', label: 'รหัสวิชา', type: 'text', required: true },
                { id: 'name', label: 'ชื่อวิชา', type: 'text', required: true },
                { id: 'learningAreaId', label: 'กลุ่มสาระการเรียนรู้', type: 'select', required: true, options: [] },
                { id: 'level', label: 'ระดับชั้น', type: 'select', required: true, options: [] }
            ],
            renderRow: (item) => {
                const learningArea = appData.learningAreas.find(la => la.id === item.learningAreaId);
                return `<td class="py-3 px-4 text-left whitespace-nowrap">${item.code}</td><td class="py-3 px-4 text-left">${item.name}</td><td class="py-3 px-4 text-left">${learningArea?.name || 'N/A'}</td><td class="py-3 px-4 text-left">${item.level}</td>`
            }
        },
        classrooms: {
            title: "จัดการข้อมูลห้องเรียน", dataKey: "classrooms",
            headers: ["รหัสห้อง", "ชื่อห้อง", "ครูประจำชั้น", "การกระทำ"],
            fields: [
                { id: 'code', label: 'รหัสห้อง', type: 'text', required: true },
                { id: 'name', label: 'ชื่อห้อง', type: 'text', required: true },
                { id: 'homeroomTeacherId', label: 'ครูประจำชั้น', type: 'select', required: false, options: [] }
            ],
            renderRow: (item) => {
                const homeroomTeacher = appData.teachers.find(t => t.id === item.homeroomTeacherId);
                return `<td class="py-3 px-4 text-left whitespace-nowrap">${item.code}</td><td class="py-3 px-4 text-left">${item.name}</td><td class="py-3 px-4 text-left">${homeroomTeacher ? homeroomTeacher.name : '<span class="text-navy-muted">ยังไม่กำหนด</span>'}</td>`;
            }
        },
        substitutions: {
            title: "แก้ไขข้อมูลการสอนแทน",
            dataKey: "substitutions",
            fields: [
                { id: 'date', label: 'วันที่', type: 'date', required: true },
                { id: 'period', label: 'คาบที่', type: 'number', required: true },
                { id: 'substituteTeacherId', label: 'ครูที่สอนแทน', type: 'select', required: true, options: [] },
                { id: 'reason', label: 'เหตุผล', type: 'textarea', required: false }
            ]
        }
    };

    const dayMap = { MON: 'จันทร์', TUE: 'อังคาร', WED: 'พุธ', THU: 'พฤหัสบดี', FRI: 'ศุกร์', SAT: 'เสาร์', SUN: 'อาทิตย์' };

    // --- HELPER FUNCTIONS ---
    const getSessionToken = () => sessionStorage.getItem('sessionToken') || '';

    const escapeHtml = (str) => {
        if (str === null || str === undefined) return '';
        return String(str)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    };

    let _skeletonTimer = null;
    window._defaultSchoolTitle = 'ระบบจัดครูสอนแทน';
    window._lastSwapSyncAt = 0;

    const resetLoaderToDefault = () => {
        $('#app-loader-logo').removeClass('hidden');
        $('#app-loader-welcome-visual').addClass('hidden');
        $('#app-loader-kicker').addClass('hidden');
        $('#app-loader-title').text(window._defaultSchoolTitle || 'ระบบจัดครูสอนแทน');
    };

    const showLoading = (text = "กำลังเชื่อมต่อระบบ โปรดรอสักครู่...") => {
        const $loader = $('#app-loader');
        if ($loader.length) {
            resetLoaderToDefault();
            $('#app-loader-text').text(text);
            $loader.removeClass('is-hidden');
        }
    };

    const showWelcomeLoader = (user, subtitle = "เข้าสู่ระบบสำเร็จ • กำลังเปิดหน้าหลัก...") => {
        const $loader = $('#app-loader');
        if (!$loader.length) return;
        const displayName = (user && (user.displayName || user.username)) || 'ผู้ใช้งาน';
        const photoUrl = user && user.photoUrl ? String(user.photoUrl).trim() : '';

        $('#app-loader-logo').addClass('hidden');
        $('#app-loader-welcome-visual').removeClass('hidden');
        $('#app-loader-kicker').text('ยินดีต้อนรับ').removeClass('hidden');
        $('#app-loader-title').text(displayName);
        $('#app-loader-text').text(subtitle);

        if (photoUrl) {
            const $img = $('#app-loader-avatar-img');
            $('#app-loader-check-emblem').addClass('hidden');
            $('#app-loader-avatar-wrap').removeClass('hidden');
            $img.off('error').on('error', function () {
                $('#app-loader-avatar-wrap').addClass('hidden');
                $('#app-loader-check-emblem').removeClass('hidden');
            }).attr('src', photoUrl);
        } else {
            $('#app-loader-avatar-wrap').addClass('hidden');
            $('#app-loader-check-emblem').removeClass('hidden');
        }

        $loader.removeClass('is-hidden');
    };

    const hideLoading = () => {
        const $loader = $('#app-loader');
        if ($loader.length) {
            $loader.addClass('is-hidden');
        }
        if (Swal.isVisible() && Swal.isLoading()) {
            Swal.close();
        }
    };
    const getDayOfWeek = (dateString) => ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'][new Date(dateString.replace(/-/g, '/')).getDay()];
    const getRoleDisplayName = (role) => ({ admin: 'ผู้ดูแลระบบ', executive: 'ผู้บริหาร', academic_head: 'หัวหน้าวิชาการ', personnel_head: 'หัวหน้าบุคลากร', teacher: 'ครูผู้สอน' }[role] || 'ไม่ระบุ');
    const escapeCsvField = (field) => {
        if (field === null || field === undefined) return '';
        const stringField = String(field);
        if (stringField.includes(',') || stringField.includes('"') || stringField.includes('\n')) { return `"${stringField.replace(/"/g, '""')}"`; }
        return stringField;
    };

    function handleBackendResponse(response, successCallback, failureCallback) {
        hideLoading();
        if (typeof response === 'string') {
            try {
                response = JSON.parse(response);
            } catch (e) {
                Swal.fire('เกิดข้อผิดพลาด', 'การตอบกลับจากเซิร์ฟเวอร์ไม่ถูกต้อง', 'error');
                if (failureCallback) failureCallback({ message: 'Invalid JSON response from server' });
                return;
            }
        }
        if (response && response.status === 'success') {
            if (successCallback) successCallback(response);
        } else {
            if (response && response.authError) {
                sessionStorage.removeItem('loggedInUser');
                sessionStorage.removeItem('sessionToken');
                currentUser = null;
                currentRole = null;
                Swal.fire('เซสชันหมดอายุ', response.message || 'กรุณาเข้าสู่ระบบใหม่', 'warning').then(() => {
                    $('#main-app-page').addClass('hidden').css('display', '');
                    $('#login-page').removeClass('hidden');
                });
                return;
            }
            const errorMessage = response ? response.message : 'เกิดข้อผิดพลาดที่ไม่รู้จัก';
            Swal.fire('เกิดข้อผิดพลาด', errorMessage, 'error');
            if (failureCallback) failureCallback(response);
        }
    }

    function handleBackendFailure(error) {
        hideLoading();
        Swal.fire('การเชื่อมต่อล้มเหลว', `ไม่สามารถติดต่อกับเซิร์ฟเวอร์ได้: ${error.message}`, 'error');
    }

    // --- THEME FUNCTIONS ---
    function applyTheme(theme) {
        const themeIcons = $('.theme-toggle-btn i');
        if (theme === 'light') {
            $('html').addClass('light-mode');
            themeIcons.removeClass('fa-sun').addClass('fa-moon');
        } else {
            $('html').removeClass('light-mode');
            themeIcons.removeClass('fa-moon').addClass('fa-sun');
        }
        if ($('#reports').is(':visible') && Object.keys(reportCharts).length > 0) {
            generateReports();
        }
    }

    // --- INITIALIZATION AND AUTH ---
    function applyPublicConfigUI(cfg) {
        if (!cfg) return;
        if (cfg.learningAreas && Array.isArray(cfg.learningAreas)) {
            appData.learningAreas = cfg.learningAreas;
        }
        if (cfg.schoolLogo) {
            $('#login-icon-default').addClass('hidden');
            $('#login-logo-img').attr('src', cfg.schoolLogo).removeClass('hidden');
            $('#app-loader-logo').attr('src', cfg.schoolLogo);
        }
        if (cfg.schoolName) {
            window._defaultSchoolTitle = cfg.schoolName;
            if (!$('#app-loader-welcome-visual').is(':visible')) {
                $('#app-loader-title').text(cfg.schoolName);
            }
        }
    }

    function applyLoadedAppData(data) {
        appData = data || {};
        window._lastSwapSyncAt = Date.now();

        const logoSetting = (appData.settings || []).find(s => s.key === 'schoolLogo');
        const schoolNameSetting = (appData.settings || []).find(s => s.key === 'schoolName');
        const publicCfg = {
            schoolLogo: logoSetting ? logoSetting.value : '',
            schoolName: schoolNameSetting ? schoolNameSetting.value : '',
            learningAreas: appData.learningAreas || []
        };
        applyPublicConfigUI(publicCfg);
        try {
            localStorage.setItem('publicConfigCache', JSON.stringify(publicCfg));
        } catch (e) {}

        if (appData.substitutions && Array.isArray(appData.substitutions)) {
            appData.substitutions.forEach(sub => {
                if (sub.date && typeof sub.date === 'string') {
                    sub.date = sub.date.split('T')[0];
                }
            });
        }
        $('#current-user-display').text(`${currentUser.displayName || currentUser.username} (${getRoleDisplayName(currentRole)})`);
        $('#login-page').addClass('hidden');
        $('#main-app-page').removeClass('hidden').css('display', 'flex');
        showSection('dashboard', $('.nav-link[onclick*="dashboard"]'));
        renderNotifications();
    }

    function initializeApp() {
        // แสดงค่าโลโก้/ชื่อโรงเรียนจากแคชทันที เพื่อไม่ต้องรอเซิร์ฟเวอร์ตอนเปิดหน้าเว็บ
        try {
            const cachedCfg = JSON.parse(localStorage.getItem('publicConfigCache') || 'null');
            if (cachedCfg) applyPublicConfigUI(cachedCfg);
        } catch (e) {}

        const loggedInUserString = sessionStorage.getItem('loggedInUser');
        const token = getSessionToken();

        // หากมีเซสชันล็อกอินอยู่แล้ว ให้ข้าม getPublicConfig() ไปโหลดข้อมูลระบบครั้งเดียวเลย (ลดการโหลด 2 รอบเหลือรอบเดียว)
        if (loggedInUserString && token) {
            checkAuth();
            return;
        }

        // ยังไม่ล็อกอิน: เปิดหน้า Login ทันที แล้วค่อยซิงค์ publicConfig เงียบๆ เบื้องหลัง
        $('#login-page').removeClass('hidden');
        $('#main-app-page').addClass('hidden').css('display', '');
        hideLoading();

        google.script.run
            .withSuccessHandler(response => {
                if (typeof response === 'string') {
                    try { response = JSON.parse(response); } catch (e) { return; }
                }
                if (response && response.status === 'success' && response.data) {
                    applyPublicConfigUI(response.data);
                    try {
                        localStorage.setItem('publicConfigCache', JSON.stringify(response.data));
                    } catch (e) {}
                }
            })
            .withFailureHandler(() => {})
            .getPublicConfig();
    }

    function loadAuthenticatedAppData(useWelcomeLoader = true) {
        const token = getSessionToken();
        if (!token) {
            checkAuth();
            return;
        }
        if (useWelcomeLoader && currentUser) {
            showWelcomeLoader(currentUser, 'กำลังโหลดข้อมูลของคุณ...');
        } else {
            showLoading("กำลังโหลดข้อมูลระบบ...");
        }
        google.script.run
            .withSuccessHandler(response => {
                handleBackendResponse(response, (res) => {
                    applyLoadedAppData(res.data);
                });
            })
            .withFailureHandler(handleBackendFailure)
            .getAllData(token);
    }

    function checkAuth() {
        const loggedInUserString = sessionStorage.getItem('loggedInUser');
        const token = getSessionToken();
        if (loggedInUserString && token) {
            currentUser = JSON.parse(loggedInUserString);
            currentRole = currentUser.role;
            loadAuthenticatedAppData(true);
        } else {
            sessionStorage.removeItem('loggedInUser');
            sessionStorage.removeItem('sessionToken');
            $('#login-page').removeClass('hidden');
            $('#main-app-page').addClass('hidden').css('display', '');
            hideLoading();
        }
    }

    function logout() {
        Swal.fire({ title: 'ออกจากระบบ?', icon: 'question', showCancelButton: true, confirmButtonText: 'ใช่, ออกจากระบบ', cancelButtonText: 'ยกเลิก' }).then((result) => {
            if (result.isConfirmed) {
                const token = getSessionToken();
                if (token) {
                    google.script.run.logoutSession(token);
                }
                sessionStorage.removeItem('loggedInUser');
                sessionStorage.removeItem('sessionToken');
                currentUser = null; currentRole = null; appData = { learningAreas: appData.learningAreas || [] };
                $('#login-form')[0].reset();
                checkAuth();
            }
        });
    }

    function openProfileModal() {
        if (!currentUser) return;
        const myTeacher = (appData.teachers || []).find(t => t.id === currentUser.teacherId) || {};
        const currentLA = myTeacher.primaryLearningAreaId || '';
        const currentGrades = (myTeacher.gradeLevels || currentUser.gradeLevels || '').split(',').map(s => s.trim()).filter(Boolean);
        const currentShopDays = (myTeacher.shopDutyDays || currentUser.shopDutyDays || '').split(',').map(s => s.trim()).filter(Boolean);

        const laOptions = '<option value="">-- ไม่ระบุ --</option>' + (appData.learningAreas || []).map(la =>
            `<option value="${escapeHtml(la.id)}" ${la.id === currentLA ? 'selected' : ''}>${escapeHtml(la.name)}</option>`
        ).join('');

        const gradeCheckboxes = STANDARD_GRADE_LEVELS.map(lv => `
            <label class="inline-flex items-center gap-1.5 text-xs cursor-pointer">
                <input type="checkbox" class="profile-grade-cb rounded" value="${escapeHtml(lv)}" ${currentGrades.includes(lv) ? 'checked' : ''}>
                <span>${escapeHtml(lv)}</span>
            </label>
        `).join('');

        const dayList = [{ v: 'MON', t: 'จ.' }, { v: 'TUE', t: 'อ.' }, { v: 'WED', t: 'พ.' }, { v: 'THU', t: 'พฤ.' }, { v: 'FRI', t: 'ศ.' }];
        const shopCheckboxes = dayList.map(d => `
            <label class="inline-flex items-center gap-1.5 text-xs cursor-pointer">
                <input type="checkbox" class="profile-shop-cb rounded" value="${d.v}" ${currentShopDays.includes(d.v) ? 'checked' : ''}>
                <span>${d.t}</span>
            </label>
        `).join('');

        const currentPhotoUrl = currentUser.photoUrl || '';
        Swal.fire({
            title: 'แก้ไขข้อมูลส่วนตัว',
            width: '560px',
            html: `
                <div class="text-left space-y-3 mt-2 max-h-[65vh] overflow-y-auto px-1">
                    <div class="flex items-center gap-3 p-2.5 rounded-xl border border-gray-500/30">
                        <img id="profile-photo-preview" src="${escapeHtml(currentPhotoUrl || 'assets/icon-192.png')}" alt="รูปโปรไฟล์" class="w-14 h-14 rounded-full object-cover border-2 border-sky-400/60 flex-shrink-0">
                        <div class="flex-1 min-w-0 space-y-1.5">
                            <label class="block text-xs font-semibold">รูปโปรไฟล์ครู (แสดงตอนเข้าสู่ระบบ)</label>
                            <div class="flex items-center gap-2">
                                <label class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-sky-500/20 text-sky-400 hover:bg-sky-500/30 cursor-pointer">
                                    <i class="fa-solid fa-camera"></i> เลือกรูปภาพ
                                    <input id="profile-photo-file" type="file" accept="image/*" class="hidden">
                                </label>
                                <button type="button" id="profile-photo-clear" class="text-xs text-rose-400 hover:underline ${currentPhotoUrl ? '' : 'hidden'}">ลบรูป</button>
                            </div>
                            <input id="profile-photo-url" type="text" class="w-full py-1 px-2.5 text-xs rounded border border-gray-500/40 bg-transparent" placeholder="หรือวางลิงก์รูปภาพ (https://...)" value="${escapeHtml(currentPhotoUrl)}">
                        </div>
                    </div>
                    <div>
                        <label class="block text-sm font-semibold mb-1">ชื่อ-นามสกุล (ชื่อที่แสดง)</label>
                        <input id="profile-display-name" type="text" class="w-full py-2 px-3 rounded border border-gray-500/40 bg-transparent" value="${escapeHtml(currentUser.displayName || '')}">
                    </div>
                    <div>
                        <label class="block text-sm font-semibold mb-1">อีเมล (สำหรับรับแจ้งเตือนสอนแทน / แลกคาบ)</label>
                        <input id="profile-email" type="email" class="w-full py-2 px-3 rounded border border-gray-500/40 bg-transparent" placeholder="example@school.ac.th" value="${escapeHtml(currentUser.email || '')}">
                    </div>
                    <div>
                        <label class="block text-sm font-semibold mb-1">กลุ่มสาระฯ หลัก</label>
                        <select id="profile-learning-area" class="w-full py-2 px-3 rounded border border-gray-500/40 bg-slate-800 text-slate-100">${laOptions}</select>
                    </div>
                    <div>
                        <label class="block text-sm font-semibold mb-1">ระดับชั้นที่สอน</label>
                        <div class="grid grid-cols-3 sm:grid-cols-5 gap-2 p-2.5 rounded border border-gray-500/30">${gradeCheckboxes}</div>
                    </div>
                    <div>
                        <label class="block text-sm font-semibold mb-1">วันเวรขายของประจำวัน</label>
                        <div class="flex flex-wrap gap-3 p-2.5 rounded border border-gray-500/30">${shopCheckboxes}</div>
                    </div>
                    <div>
                        <label class="block text-sm font-semibold mb-1">เปลี่ยนรหัสผ่านใหม่ (เว้นว่างไว้หากไม่ต้องการเปลี่ยน)</label>
                        <input id="profile-new-password" type="password" class="w-full py-2 px-3 rounded border border-gray-500/40 bg-transparent" placeholder="อย่างน้อย 6 ตัวอักษร">
                    </div>
                </div>
            `,
            didOpen: () => {
                const fileInput = document.getElementById('profile-photo-file');
                const urlInput = document.getElementById('profile-photo-url');
                const preview = document.getElementById('profile-photo-preview');
                const clearBtn = document.getElementById('profile-photo-clear');

                urlInput.addEventListener('input', () => {
                    const val = urlInput.value.trim();
                    preview.src = val || 'assets/icon-192.png';
                    clearBtn.classList.toggle('hidden', !val);
                });

                clearBtn.addEventListener('click', () => {
                    urlInput.value = '';
                    preview.src = 'assets/icon-192.png';
                    clearBtn.classList.add('hidden');
                });

                fileInput.addEventListener('change', (ev) => {
                    const file = ev.target.files && ev.target.files[0];
                    if (!file) return;
                    const reader = new FileReader();
                    reader.onload = (e) => {
                        const img = new Image();
                        img.onload = () => {
                            const size = 160;
                            const canvas = document.createElement('canvas');
                            canvas.width = size;
                            canvas.height = size;
                            const ctx = canvas.getContext('2d');
                            const minSide = Math.min(img.width, img.height);
                            const sx = (img.width - minSide) / 2;
                            const sy = (img.height - minSide) / 2;
                            ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);
                            const dataUrl = canvas.toDataURL('image/jpeg', 0.78);
                            urlInput.value = dataUrl;
                            preview.src = dataUrl;
                            clearBtn.classList.remove('hidden');
                        };
                        img.src = e.target.result;
                    };
                    reader.readAsDataURL(file);
                });
            },
            showCancelButton: true,
            confirmButtonText: 'บันทึกข้อมูล',
            cancelButtonText: 'ยกเลิก',
            preConfirm: () => {
                const displayName = document.getElementById('profile-display-name').value.trim();
                const email = document.getElementById('profile-email').value.trim();
                const photoUrl = document.getElementById('profile-photo-url').value.trim();
                const primaryLearningAreaId = document.getElementById('profile-learning-area').value;
                const gradeLevels = Array.from(document.querySelectorAll('.profile-grade-cb:checked')).map(el => el.value).join(',');
                const shopDutyDays = Array.from(document.querySelectorAll('.profile-shop-cb:checked')).map(el => el.value).join(',');
                const newPassword = document.getElementById('profile-new-password').value;

                if (!displayName) {
                    Swal.showValidationMessage('กรุณากรอกชื่อ-นามสกุล');
                    return false;
                }
                if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
                    Swal.showValidationMessage('รูปแบบอีเมลไม่ถูกต้อง');
                    return false;
                }
                if (newPassword && newPassword.trim().length < 6) {
                    Swal.showValidationMessage('รหัสผ่านใหม่ต้องมีอย่างน้อย 6 ตัวอักษร');
                    return false;
                }
                return { displayName, email, photoUrl, primaryLearningAreaId, gradeLevels, shopDutyDays, newPassword: newPassword.trim() };
            }
        }).then((result) => {
            if (result.isConfirmed) {
                showLoading('กำลังบันทึกข้อมูลลง Google Sheet...');
                google.script.run
                    .withSuccessHandler(response => {
                        handleBackendResponse(response, (res) => {
                            if (res.user) {
                                currentUser = res.user;
                                sessionStorage.setItem('loggedInUser', JSON.stringify(currentUser));
                                $('#current-user-display').text(`${currentUser.displayName || currentUser.username} (${getRoleDisplayName(currentRole)})`);
                                const uIdx = (appData.users || []).findIndex(u => u.id === currentUser.id);
                                if (uIdx !== -1) appData.users[uIdx] = currentUser;
                            }
                            if (res.teacher) {
                                appData.teachers = appData.teachers || [];
                                const tIdx = appData.teachers.findIndex(t => t.id === res.teacher.id);
                                if (tIdx !== -1) appData.teachers[tIdx] = res.teacher;
                                else appData.teachers.push(res.teacher);
                            }
                            Swal.fire('สำเร็จ', res.message || 'บันทึกข้อมูลเรียบร้อยแล้ว', 'success');
                        });
                    })
                    .withFailureHandler(handleBackendFailure)
                    .updateMyProfile(result.value, getSessionToken());
            }
        });
    }

    // --- UI & NAVIGATION ---
    function toggleSubmenu(submenuId, btnElement) {
        const submenu = $(`#${submenuId}`);
        const icon = $(btnElement).find('.submenu-icon');
        if (submenu.hasClass('hidden')) {
            submenu.hide().removeClass('hidden').slideDown(200);
            icon.addClass('rotate-180');
        } else {
            submenu.slideUp(200, function () { $(this).addClass('hidden').css('display', ''); });
            icon.removeClass('rotate-180');
        }
    }

    function applyRolePermissions() {
        // ระบบใหม่: เช็คสิทธิ์จาก attribute data-roles="role1,role2,..." บนแต่ละ element
        // (แทนที่ระบบ class คงที่แบบเดิม เพื่อให้กำหนดสิทธิ์ได้ละเอียดเป็นรายเมนู)
        $('[data-roles]').each(function () {
            const allowedRoles = $(this).data('roles').toString().split(',').map(r => r.trim());
            $(this).toggle(allowedRoles.includes(currentRole));
        });
        // คงคลาสเดิมไว้เผื่อมีจุดอื่นในระบบอ้างอิงอยู่ (backward compatibility)
        $('.admin-only, .academic-head-only, .teacher-only, .admin-academic-head-only, .admin-academic-head-teacher').hide();
        if (currentRole === 'admin') { $('.admin-only, .academic-head-only, .admin-academic-head-only, .admin-academic-head-teacher').show(); }
        else if (currentRole === 'academic_head') { $('.academic-head-only, .admin-academic-head-only, .admin-academic-head-teacher').show(); }
        else if (currentRole === 'teacher') { $('.teacher-only, .admin-academic-head-teacher').show(); }

        // ครูระดับอนุบาล: จำกัดเมนูให้เห็นเฉพาะ "แจ้งลางาน" ในหมวดงานบุคลากรเท่านั้น
        if (currentRole === 'teacher') {
            const teacherGradeLevels = (currentUser.gradeLevels || '').toString().split(',').map(s => s.trim());
            const isKindergartenTeacher = teacherGradeLevels.some(lv => lv.includes('อนุบาล'));
            if (isKindergartenTeacher) {
                // ซ่อนหมวด "งานวิชาการ" ทั้งหมด (ตารางสอน, หาคู่แลกคาบสอน ฯลฯ ไม่จำเป็นสำหรับครูอนุบาลตามที่ระบุ)
                $('#submenu-academic').closest('li[data-roles]').hide();
                // ในหมวด "งานบุคลากร" ซ่อนทุกเมนูย่อย ยกเว้น "แจ้งลางาน"
                $('#submenu-personnel > li').hide();
                $('#menu-item-leave-request').show();
            }
        }
    }

    function showSection(sectionId, element) {
        if (_skeletonTimer) {
            clearTimeout(_skeletonTimer);
            _skeletonTimer = null;
        }
        $('.current-section').removeClass('current-section section-reveal').addClass('hidden');
        $('.nav-link').removeClass('active');
        if (element) { $(element).addClass('active'); }

        const $target = (listManagementConfig[sectionId] && sectionId !== 'substitutions')
            ? $('#list-management-section')
            : $(`#${sectionId}`);

        const $skeleton = $('#section-skeleton');
        if ($skeleton.length) {
            $skeleton.removeClass('hidden');
            _skeletonTimer = setTimeout(() => {
                $skeleton.addClass('hidden');
                $target.removeClass('hidden').addClass('current-section section-reveal');
                if (listManagementConfig[sectionId] && sectionId !== 'substitutions') {
                    renderListManagement(sectionId);
                }
                updateUIForSection(sectionId);
                _skeletonTimer = null;
            }, 220);
        } else {
            $target.removeClass('hidden').addClass('current-section section-reveal');
            if (listManagementConfig[sectionId] && sectionId !== 'substitutions') {
                renderListManagement(sectionId);
            }
            updateUIForSection(sectionId);
        }

        if ($(window).width() < 768 && $('#sidebar').hasClass('sidebar-open')) {
            $('#menu-toggle').click();
        }
    }

    function updateUIForSection(sectionId) {
        applyRolePermissions();
        if (sectionId === 'dashboard') updateDashboard();
        if (sectionId === 'schedules') populateScheduleTeacherSelect();
        if (sectionId === 'substitutions') populateSubstitutionForm();
        if (sectionId === 'all-substitutions') renderAllSubstitutions();
        if (sectionId === 'reports') generateReports();
        if (sectionId === 'swap-classes') initializeSwapClasses();
        if (sectionId === 'settings') { populateSettingsForm(); loadLineAdminSettings(); }
        if (sectionId === 'finder') initializeFinder();
        if (sectionId === 'print-form') initializePrintForm();
        if (sectionId === 'leave-request') renderLeaveRequestSection();
        if (sectionId === 'leave-manage') renderLeaveManagementSection();
        if (sectionId === 'leave-history') renderLeaveHistorySection();
        if (sectionId === 'print-leave-summary') renderLeaveSummarySection();
    }

    // --- LEAVE SYSTEM FUNCTIONS ---
    function renderLeaveRequestSection() {
        const tbody = $('#my-leaves-table-body').empty();
        const myLeaves = (appData.leaves || []).filter(l => l.teacherId === currentUser.teacherId);
        myLeaves.sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
        
        if (myLeaves.length === 0) {
            tbody.append('<tr><td colspan="4" class="text-center py-4 text-navy-muted">ยังไม่มีประวัติการลา</td></tr>');
            return;
        }

        const groupedLeaves = {};
        myLeaves.forEach(leave => {
            if (!groupedLeaves[leave.timestamp]) {
                groupedLeaves[leave.timestamp] = [];
            }
            groupedLeaves[leave.timestamp].push(leave);
        });

        Object.keys(groupedLeaves).sort((a, b) => new Date(b) - new Date(a)).forEach(timestamp => {
            const group = groupedLeaves[timestamp];
            group.sort((a, b) => new Date(a.leaveDate) - new Date(b.leaveDate));
            const startDate = group[0].leaveDate;
            const endDate = group[group.length - 1].leaveDate;
            
            let dateStr = formatDateThai(startDate);
            if (startDate !== endDate) {
                dateStr += ` - ${formatDateThai(endDate)}`;
            }

            const isAllResolved = group.every(l => l.status !== 'pending');
            const statusHtml = !isAllResolved 
                ? '<span class="px-2 inline-flex text-xs leading-5 font-semibold rounded-full bg-yellow-100 text-yellow-800">รอดำเนินการ</span>'
                : '<span class="px-2 inline-flex text-xs leading-5 font-semibold rounded-full bg-green-100 text-green-800">จัดสอนแทนแล้ว</span>';
            
            const reason = group[0].reason;
            
            tbody.append(`
                <tr class="table-row-hover border-b border-navy-light/50">
                    <td class="py-3 px-4">${dateStr}</td>
                    <td class="py-3 px-4">${reason}</td>
                    <td class="py-3 px-4 text-center">${statusHtml}</td>
                    <td class="py-3 px-4 text-center">
                        <button onclick="printLeaveForm('${timestamp}')" class="text-sky-400 hover:text-sky-300 font-medium text-xs flex items-center justify-center gap-1 mx-auto" title="พิมพ์ใบลา">
                            <i class="fa-solid fa-print"></i> พิมพ์ใบลา
                        </button>
                    </td>
                </tr>
            `);
        });
    }

    function renderLeaveManagementSection() {
        const container = $('#all-leaves-container').empty();
        const emptyState = $('#leave-manage-empty');
        
        // Ensure event listeners are attached (only once)
        if (!container.data('events-bound')) {
            $('#leave-manage-search').on('keyup', renderLeaveManagementSection);
            $('#leave-manage-status').on('change', renderLeaveManagementSection);
            $('#leave-manage-date').on('change', renderLeaveManagementSection);
            container.data('events-bound', true);
        }

        let leaves = appData.leaves || [];
        
        // Get filter values
        const searchQuery = $('#leave-manage-search').val().toLowerCase();
        const statusFilter = $('#leave-manage-status').val();
        const dateFilter = $('#leave-manage-date').val();

        if (leaves.length === 0) {
            container.hide();
            emptyState.show();
            return;
        }

        // Group by timestamp to treat a single leave request (which might span days) as one item
        const groupedLeaves = {};
        leaves.forEach(l => {
            if (!groupedLeaves[l.timestamp]) groupedLeaves[l.timestamp] = [];
            groupedLeaves[l.timestamp].push(l);
        });

        const filteredGroups = [];
        Object.values(groupedLeaves).forEach(group => {
            group.sort((a, b) => new Date(a.leaveDate) - new Date(b.leaveDate));
            const firstLeave = group[0];
            const teacher = appData.teachers.find(t => t.id === firstLeave.teacherId);
            const teacherName = teacher ? teacher.name.toLowerCase() : '';
            const reason = firstLeave.reason.toLowerCase();
            const groupStatus = group.some(l => l.status === 'pending') ? 'pending' : 'arranged';
            const groupDates = group.map(l => l.leaveDate);

            // Apply filters
            let matchesSearch = teacherName.includes(searchQuery) || reason.includes(searchQuery);
            let matchesStatus = statusFilter === '' || groupStatus === statusFilter;
            let matchesDate = dateFilter === '' || groupDates.includes(dateFilter);

            if (matchesSearch && matchesStatus && matchesDate) {
                filteredGroups.push({ group, groupStatus, teacher });
            }
        });

        if (filteredGroups.length === 0) {
            container.hide();
            emptyState.show();
            return;
        }

        container.show();
        emptyState.hide();

        // Sort groups by timestamp descending
        filteredGroups.sort((a, b) => new Date(b.group[0].timestamp) - new Date(a.group[0].timestamp));

        filteredGroups.forEach(({ group, groupStatus, teacher }) => {
            const firstLeave = group[0];
            const lastLeave = group[group.length - 1];
            
            let dateStr = formatDateThai(firstLeave.leaveDate);
            if (group.length > 1) {
                dateStr += ` - ${formatDateThai(lastLeave.leaveDate)}`;
            }

            const statusBadgeHtml = groupStatus === 'pending'
                ? '<span class="px-3 py-1 inline-flex text-xs leading-5 font-semibold rounded-full bg-yellow-100/10 text-yellow-500 border border-yellow-500/20"><i class="fa-solid fa-clock mr-1.5 mt-0.5"></i> รอดำเนินการ</span>'
                : '<span class="px-3 py-1 inline-flex text-xs leading-5 font-semibold rounded-full bg-green-100/10 text-green-500 border border-green-500/20"><i class="fa-solid fa-check-circle mr-1.5 mt-0.5"></i> จัดสอนแทนแล้ว</span>';
            
            let manageActionsHtml = '';
            if (groupStatus === 'pending') {
                let buttonsHtml = group.filter(l => l.status === 'pending').map(l => {
                    const shortDate = formatDateThai(l.leaveDate).replace(/พ\.ศ\. \d{4}/, '').trim();
                    return `<div class="mb-3 p-3 bg-navy-main rounded-md border border-navy-light/50">
                                <div class="text-sm font-semibold text-navy-light mb-2"><i class="fa-regular fa-calendar text-navy-muted mr-1"></i> ${shortDate}</div>
                                <div class="flex gap-2">
                                    <button onclick="arrangeLeaveSubstitution('${l.teacherId}', '${l.leaveDate}', '${l.reason}')" class="flex-1 bg-sky-600 hover:bg-sky-500 text-white font-medium py-1.5 px-2 rounded text-xs transition-colors"><i class="fa-solid fa-people-arrows mr-1"></i> จัดสอนแทน</button>
                                    <button onclick="markLeaveAsArranged('${l.id}', '${l.teacherId}', '${l.leaveDate}', '${(l.reason || '').replace(/'/g, "\\'")}')" class="flex-1 bg-emerald-600 hover:bg-emerald-500 text-white font-medium py-1.5 px-2 rounded text-xs transition-colors"><i class="fa-solid fa-check mr-1"></i> ยืนยันรับทราบ</button>
                                </div>
                            </div>`;
                }).join('');
                
                manageActionsHtml = `<div class="mt-4 border-t border-navy-light/50 pt-4">
                                        <h4 class="text-xs font-semibold text-navy-muted uppercase mb-3 tracking-wider">จัดการคาบสอนแทน</h4>
                                        ${buttonsHtml}
                                     </div>`;
            }

            const cardHtml = `
                <div class="bg-navy-main rounded-xl border border-navy-light/50 p-5 shadow-sm hover:shadow-md transition-shadow flex flex-col h-full">
                    <div class="flex justify-between items-start mb-4">
                        <div>
                            <h3 class="text-lg font-semibold text-navy-light">${teacher ? teacher.name : 'N/A'}</h3>
                            <p class="text-sm text-navy-muted mt-1"><i class="fa-solid fa-calendar-day mr-1"></i> ${dateStr}</p>
                        </div>
                        <div>
                            ${statusBadgeHtml}
                        </div>
                    </div>
                    
                    <div class="mb-4">
                        <div class="bg-navy-card p-3 rounded-md border border-navy-light/30">
                            <span class="text-xs text-navy-muted block mb-1">เหตุผลการลา</span>
                            <p class="text-sm text-navy-light font-medium">${firstLeave.reason}</p>
                        </div>
                    </div>

                    ${manageActionsHtml}

                    <div class="mt-auto pt-4 flex justify-end">
                        <button onclick="printLeaveForm('${firstLeave.timestamp}')" class="text-sky-400 hover:text-sky-300 font-medium text-sm flex items-center transition-colors">
                            <i class="fa-solid fa-print mr-2"></i> พิมพ์ใบลา
                        </button>
                    </div>
                </div>
            `;
            container.append(cardHtml);
        });
    }

    function arrangeLeaveSubstitution(teacherId, leaveDate, reason) {
        showSection('substitutions');
        $('#absent-teacher-id').val(teacherId).trigger('change');
        $('#absence-date').val(leaveDate);
        $('#absence-reason').val(reason);
        setTimeout(() => {
            $('#absence-form').submit();
        }, 300);
    }

    function markLeaveAsArranged(leaveId, teacherId, leaveDate, reason) {
        showLoading("กำลังอัปเดตสถานะ...");
        google.script.run
            .withSuccessHandler(response => {
                handleBackendResponse(response, () => {
                    const leave = (appData.leaves || []).find(l => l.id === leaveId);
                    if (leave) leave.status = 'arranged';
                    Swal.fire({
                        title: 'ยืนยันรับทราบเรียบร้อยแล้ว',
                        text: 'ระบบจะพาไปยังหน้าจัดสอนแทนสำหรับวันลานี้ต่อทันที',
                        icon: 'success',
                        timer: 1500,
                        showConfirmButton: false
                    }).then(() => {
                        // เพิ่มการจัดสอนแทนต่อทันทีหลังยืนยันรับทราบ ตามที่ขอ
                        if (teacherId && leaveDate) {
                            arrangeLeaveSubstitution(teacherId, leaveDate, reason || '');
                        } else {
                            renderLeaveManagementSection();
                        }
                    });
                });
            })
            .withFailureHandler(handleBackendFailure)
            .updateLeaveStatus(leaveId, 'arranged', getSessionToken());
    }
    function renderLeaveHistorySection() {
        const $teacherSelect = $('#leave-history-teacher-select');
        const $btnSearch = $('#btn-search-leave-history');

        // เติมรายชื่อครู/บุคลากรใน Dropdown (ครั้งเดียว)
        if ($teacherSelect.children().length === 0) {
            $teacherSelect.append('<option value="">-- เลือกครู/บุคลากร --</option>');
            appData.teachers.forEach(t => {
                $teacherSelect.append(`<option value="${t.id}">${t.name}</option>`);
            });
        }

        $btnSearch.off('click').on('click', generateLeaveHistoryReport);
    }

    function generateLeaveHistoryReport() {
        const teacherId = $('#leave-history-teacher-select').val();
        const startDate = $('#leave-history-start-date').val();
        const endDate = $('#leave-history-end-date').val();

        const $summaryCards = $('#leave-history-summary-cards');
        const $results = $('#leave-history-results');
        const $empty = $('#leave-history-empty');
        const $tbody = $('#leave-history-table-body').empty();

        if (!teacherId) {
            Swal.fire('แจ้งเตือน', 'กรุณาเลือกครู/บุคลากรก่อนค้นหา', 'warning');
            return;
        }

        let leaves = (appData.leaves || []).filter(l => l.teacherId === teacherId);
        if (startDate) leaves = leaves.filter(l => l.leaveDate >= startDate);
        if (endDate) leaves = leaves.filter(l => l.leaveDate <= endDate);
        leaves.sort((a, b) => new Date(b.leaveDate) - new Date(a.leaveDate));

        if (leaves.length === 0) {
            $summaryCards.addClass('hidden');
            $results.addClass('hidden');
            $empty.removeClass('hidden');
            return;
        }

        $empty.addClass('hidden');
        $results.removeClass('hidden');
        $summaryCards.removeClass('hidden');

        // สรุปประเภทการลาที่พบบ่อยที่สุด (ไม่รวม "ไปราชการ" เพราะไม่นับเป็นวันลาปกติ)
        const typeCounts = {};
        const regularLeaves = leaves.filter(l => (l.leaveType || '').trim() !== 'ไปราชการ');
        const businessTripCount = leaves.length - regularLeaves.length;
        regularLeaves.forEach(l => {
            let typeKey = (l.leaveType || '').trim();
            if (typeKey === 'ป่วย' || typeKey === 'ลาป่วย') typeKey = 'ลาป่วย';
            else if (typeKey === 'กิจส่วนตัว' || typeKey === 'ลากิจส่วนตัว' || typeKey === 'ลากิจ') typeKey = 'ลากิจส่วนตัว';
            else if (typeKey === 'คลอดบุตร' || typeKey === 'ลาคลอดบุตร' || typeKey === 'ลาคลอด') typeKey = 'ลาคลอด';
            else {
                const r = (l.reason || '').trim();
                if (r.includes('ป่วย')) typeKey = 'ลาป่วย';
                else if (r.includes('กิจ')) typeKey = 'ลากิจส่วนตัว';
                else if (r.includes('คลอด')) typeKey = 'ลาคลอด';
                else typeKey = 'อื่นๆ';
            }
            typeCounts[typeKey] = (typeCounts[typeKey] || 0) + 1;
        });
        const topType = Object.entries(typeCounts).sort((a, b) => b[1] - a[1])[0];

        $('#leave-history-total-count').text(regularLeaves.length);
        $('#leave-history-top-type').text(topType ? `${topType[0]} (${topType[1]})` : (businessTripCount > 0 ? '-' : '-'));
        $('#leave-history-pending-count').text(leaves.filter(l => l.status === 'pending').length);

        leaves.forEach(l => {
            const statusHtml = l.status === 'pending'
                ? '<span class="px-2 py-0.5 inline-flex text-xs leading-5 font-semibold rounded-full bg-yellow-100/10 text-yellow-500 border border-yellow-500/20">รอดำเนินการ</span>'
                : '<span class="px-2 py-0.5 inline-flex text-xs leading-5 font-semibold rounded-full bg-green-100/10 text-green-500 border border-green-500/20">จัดสอนแทนแล้ว</span>';
            $tbody.append(`<tr class="table-row-hover border-b border-navy-light/50">
                <td class="py-2 px-4">${formatDateThai(l.leaveDate)}</td>
                <td class="py-2 px-4">${l.leaveType || '-'}</td>
                <td class="py-2 px-4">${l.reason || '-'}</td>
                <td class="py-2 px-4">${statusHtml}</td>
            </tr>`);
        });
    }

    function renderLeaveSummarySection() {
        const typeSelect = $('#leave-summary-type');
        const dateContainer = $('#leave-summary-date-container');
        const monthContainer = $('#leave-summary-month-container');
        const dateInput = $('#leave-summary-date');
        const monthInput = $('#leave-summary-month');
        const btnSearch = $('#btn-search-leave-summary');
        const btnPrint = $('#btn-print-leave-summary');

        // Toggle inputs based on type
        typeSelect.off('change').on('change', function() {
            if ($(this).val() === 'daily') {
                dateContainer.removeClass('hidden');
                monthContainer.addClass('hidden');
            } else {
                dateContainer.addClass('hidden');
                monthContainer.removeClass('hidden');
            }
        });

        // Set default date to today
        const today = new Date();
        const dateStr = today.toISOString().split('T')[0];
        const monthStr = dateStr.substring(0, 7);
        if (!dateInput.val()) dateInput.val(dateStr);
        if (!monthInput.val()) monthInput.val(monthStr);

        btnSearch.off('click').on('click', generateLeaveSummaryReport);
        btnPrint.off('click').on('click', () => {
            const leavesData = $('#leave-summary-preview-body').data('leavesData');
            const type = typeSelect.val();
            const dateVal = type === 'daily' ? dateInput.val() : monthInput.val();
            if (leavesData && leavesData.length > 0) {
                printLeaveSummaryReport(leavesData, type, dateVal);
            }
        });
    }

    function generateLeaveSummaryReport() {
        const type = $('#leave-summary-type').val();
        const dateVal = $('#leave-summary-date').val();
        const monthVal = $('#leave-summary-month').val();
        
        let filteredLeaves = [];
        let displayTitle = '';

        if (type === 'daily') {
            if (!dateVal) { Swal.fire('แจ้งเตือน', 'กรุณาเลือกวันที่', 'warning'); return; }
            filteredLeaves = (appData.leaves || []).filter(l => l.leaveDate === dateVal);
            displayTitle = `ข้อมูลสรุปการลาประจำวันที่ ${formatDateThai(dateVal)}`;
        } else {
            if (!monthVal) { Swal.fire('แจ้งเตือน', 'กรุณาเลือกเดือนและปี', 'warning'); return; }
            // monthVal is YYYY-MM
            filteredLeaves = (appData.leaves || []).filter(l => l.leaveDate.startsWith(monthVal));
            const [year, month] = monthVal.split('-');
            const thaiMonth = new Date(year, month - 1, 1).toLocaleDateString('th-TH', { month: 'long', year: 'numeric' });
            displayTitle = `ข้อมูลสรุปการลาประจำเดือน ${thaiMonth}`;
        }

        const previewContainer = $('#leave-summary-preview');
        const noDataContainer = $('#leave-summary-no-data');
        const tbody = $('#leave-summary-preview-body').empty();
        const btnPrint = $('#btn-print-leave-summary');
        
        $('#leave-summary-preview-title').text(displayTitle);

        if (filteredLeaves.length === 0) {
            previewContainer.addClass('hidden');
            noDataContainer.removeClass('hidden');
            btnPrint.addClass('hidden');
            tbody.removeData('leavesData');
        } else {
            // Group by teacher and summarize reasons
            const teacherGroups = {};
            filteredLeaves.forEach(leave => {
                if (!teacherGroups[leave.teacherId]) {
                    teacherGroups[leave.teacherId] = {
                        teacherId: leave.teacherId,
                        teacherName: appData.teachers.find(t => t.id === leave.teacherId)?.name || 'N/A',
                        reasons: {},
                        totalDays: 0,
                        originalLeaves: []
                    };
                }
                let typeKey = (leave.leaveType || '').trim();
                if (typeKey === 'ป่วย' || typeKey === 'ลาป่วย') typeKey = 'ลาป่วย';
                else if (typeKey === 'กิจส่วนตัว' || typeKey === 'ลากิจส่วนตัว' || typeKey === 'ลากิจ') typeKey = 'ลากิจส่วนตัว';
                else if (typeKey === 'คลอดบุตร' || typeKey === 'ลาคลอดบุตร' || typeKey === 'ลาคลอด') typeKey = 'ลาคลอด';
                else {
                    // Try to guess from reason if leaveType is missing or not standard
                    const r = (leave.reason || '').trim();
                    if (r.includes('ป่วย')) typeKey = 'ลาป่วย';
                    else if (r.includes('กิจ')) typeKey = 'ลากิจส่วนตัว';
                    else if (r.includes('คลอด')) typeKey = 'ลาคลอด';
                    else typeKey = 'อื่นๆ'; 
                }

                teacherGroups[leave.teacherId].reasons[typeKey] = (teacherGroups[leave.teacherId].reasons[typeKey] || 0) + 1;
                teacherGroups[leave.teacherId].totalDays++;
                teacherGroups[leave.teacherId].originalLeaves.push(leave);
            });

            // Convert to array and sort by teacher name
            const groupedLeaves = Object.values(teacherGroups).sort((a, b) => a.teacherName.localeCompare(b.teacherName));

            groupedLeaves.forEach((group, index) => {
                const detailsArr = [];
                for (const [r, count] of Object.entries(group.reasons)) {
                    detailsArr.push(`${r} (${count} วัน)`);
                }
                const detailsHtml = detailsArr.join(', ');
                
                tbody.append(`
                    <tr class="table-row-hover border-b border-navy-light/50">
                        <td class="py-2 px-4">${index + 1}</td>
                        <td class="py-2 px-4">${group.teacherName}</td>
                        <td class="py-2 px-4">${detailsHtml}</td>
                        <td class="py-2 px-4 text-center font-bold">${group.totalDays}</td>
                        <td class="py-2 px-4 text-center">
                            <button onclick="viewTeacherLeaveDetails('${group.teacherId}')" class="text-sky-400 hover:text-sky-300 transition-colors" title="ดูรายละเอียด">
                                <i class="fa-solid fa-circle-info"></i> รายละเอียด
                            </button>
                        </td>
                    </tr>
                `);
            });

            // Store data for printing
            tbody.data('leavesData', groupedLeaves);
            
            previewContainer.removeClass('hidden');
            noDataContainer.addClass('hidden');
            btnPrint.removeClass('hidden');
        }
    }

    function printLeaveSummaryReport(leavesData, type, dateVal) {
        if (!leavesData || leavesData.length === 0) return;

        let reportHeaderDate = '';
        if (type === 'daily') {
            reportHeaderDate = formatDateThai(dateVal);
        } else {
            const [year, month] = dateVal.split('-');
            reportHeaderDate = new Date(year, month - 1, 1).toLocaleDateString('th-TH', { month: 'long', year: 'numeric' });
        }

        const getSetting = (key, defaultVal = '') => appData.settings?.find(st => st.key === key)?.value || defaultVal;
        const schoolLogoId = getSetting('schoolLogoId', '');
        const schoolName = getSetting('schoolName', 'โรงเรียนบ้านประถมศึกษา');
        const departmentName = getSetting('departmentName', 'สำนักงานเขตพื้นที่การศึกษาประถมศึกษา');
        const academicHeadName = getSetting('academicHeadName', 'นางสาวรุ่งนภา สุธา');
        const directorName = getSetting('directorName', 'นายประการณ์ จันพุฒ');

        const renderHtml = (logoBase64) => {
            let tbodyHtml = '';
            leavesData.forEach((group, i) => {
                const detailsArr = [];
                for (const [r, count] of Object.entries(group.reasons)) {
                    detailsArr.push(`${r} (${count} วัน)`);
                }
                const detailsText = detailsArr.join(', ');
                
                tbodyHtml += `
                    <tr>
                        <td style="border: 1px solid #000; padding: 6px; text-align: center;">${i + 1}</td>
                        <td style="border: 1px solid #000; padding: 6px;">${group.teacherName}</td>
                        <td style="border: 1px solid #000; padding: 6px;">${detailsText}</td>
                        <td style="border: 1px solid #000; padding: 6px; text-align: center; font-weight: bold;">${group.totalDays}</td>
                        <td style="border: 1px solid #000; padding: 6px;"></td>
                    </tr>
                `;
            });

            const html = `
                <div style="page-break-after: auto;">
                    <table style="width: 100%; border-collapse: collapse; border: none;">
                        <thead>
                            <tr>
                                <td colspan="6" style="border: none; text-align: center; padding-bottom: 15px;">
                                    ${logoBase64 ? '<img src="' + logoBase64 + '" style="height: 60px; display: block; margin: 0 auto 10px auto;">' : ''}
                                    <div style="font-size: 18pt; font-weight: 700; line-height: 1.2; margin: 0;">${schoolName}</div>
                                    <div style="font-size: 16pt; font-weight: 600; line-height: 1.2; margin: 0;">${departmentName}</div>
                                    <div style="font-size: 16pt; font-weight: 600; line-height: 1.2; margin: 0; margin-top: 10px;">รายงานสรุปการลา ประจำ${type === 'daily' ? 'วันที่' : 'เดือน'} ${reportHeaderDate}</div>
                                </td>
                            </tr>
                            <tr>
                                <th style="width: 8%; border: 1px solid #000; padding: 6px; background-color: #f0f0f0; font-weight: 600; text-align: center; font-size: 14pt;">ลำดับ</th>
                                <th style="width: 30%; border: 1px solid #000; padding: 6px; background-color: #f0f0f0; font-weight: 600; text-align: center; font-size: 14pt;">ชื่อ - นามสกุล</th>
                                <th style="width: 35%; border: 1px solid #000; padding: 6px; background-color: #f0f0f0; font-weight: 600; text-align: center; font-size: 14pt;">รายละเอียดการลา</th>
                                <th style="width: 12%; border: 1px solid #000; padding: 6px; background-color: #f0f0f0; font-weight: 600; text-align: center; font-size: 14pt;">รวม (วัน)</th>
                                <th style="width: 15%; border: 1px solid #000; padding: 6px; background-color: #f0f0f0; font-weight: 600; text-align: center; font-size: 14pt;">หมายเหตุ</th>
                            </tr>
                        </thead>
                        <tbody>
                            ${tbodyHtml}
                        </tbody>
                    </table>
                    <table style="width: 100%; border-collapse: collapse; margin-top: 40px; font-size: 14pt; line-height: 1.2; border: none; page-break-inside: avoid;">
                        <tr>
                            <td style="width: 50%; text-align: center; padding: 10px 0; border: none;">
                                ลงชื่อ ........................................<br>
                                ( ${academicHeadName} )<br>
                                หัวหน้าวิชาการ
                            </td>
                            <td style="width: 50%; text-align: center; padding: 10px 0; border: none;">
                                ลงชื่อ .......................................<br>
                                ( ${directorName} )<br>
                                ผู้อำนวยการโรงเรียน
                            </td>
                        </tr>
                    </table>
                </div>
            `;

            const printWindow = window.open('', '_blank');
            printWindow.document.write(`
                <!DOCTYPE html>
                <html>
                <head>
                    <title>พิมพ์สรุปการลา</title>
                    <link href="https://fonts.googleapis.com/css2?family=Sarabun:wght@400;600;700&display=swap" rel="stylesheet" id="sarabun-font">
                    <style>
                        body {
                            font-family: 'Sarabun', 'TH SarabunPSK', Arial, sans-serif !important;
                            font-size: 12pt;
                            color: #000;
                            margin: 0;
                            padding: 20px;
                        }
                        table { page-break-inside: auto; }
                        tr    { page-break-inside: avoid; page-break-after: auto; }
                        thead { display: table-header-group; }
                        tfoot { display: table-footer-group; }
                        @media print {
                            @page { size: A4 portrait; margin: 15mm; }
                        }
                    </style>
                </head>
                <body>
                    ${html}
                </body>
                </html>
            `);
            printWindow.document.close();
            printWindow.focus();

            let fontLoaded = false;
            printWindow.document.getElementById('sarabun-font').addEventListener('load', () => { fontLoaded = true; });
            
            setTimeout(() => {
                printWindow.print();
                printWindow.addEventListener('afterprint', () => { printWindow.close(); });
            }, 1000); // Give it a second to load fonts
        };

        if (schoolLogoId && schoolLogoId.trim() !== '') {
            showLoading("กำลังเตรียมเอกสาร...");
            google.script.run
                .withSuccessHandler(res => {
                    hideLoading();
                    renderHtml(res && res.status === 'success' ? res.base64 : '');
                })
                .withFailureHandler(err => {
                    hideLoading();
                    renderHtml('');
                })
                .getLogoBase64(schoolLogoId);
        } else {
            renderHtml(null);
        }
    }

    function viewTeacherLeaveDetails(teacherId) {
        const groupedLeaves = $('#leave-summary-preview-body').data('leavesData') || [];
        const group = groupedLeaves.find(g => g.teacherId === teacherId);
        if (!group) return;

        $('#leave-details-modal').data('currentTeacherId', teacherId);
        $('#leave-details-modal-title').text('รายละเอียดการลา - ' + group.teacherName);

        const tbody = $('#leave-details-modal-body').empty();
        
        // Sort leaves by date
        const sortedLeaves = [...group.originalLeaves].sort((a, b) => new Date(a.leaveDate) - new Date(b.leaveDate));
        
        sortedLeaves.forEach(leave => {
            const statusHtml = leave.status === 'pending' 
                ? '<span class="text-yellow-500 font-semibold text-xs">รอดำเนินการ</span>'
                : '<span class="text-green-500 font-semibold text-xs">จัดสอนแทนแล้ว</span>';
            
            tbody.append(`
                <tr class="border-b border-navy-light/30 hover:bg-navy-card/50 transition-colors">
                    <td class="py-3 px-2 align-top whitespace-nowrap">${formatDateThai(leave.leaveDate)}</td>
                    <td class="py-3 px-2 align-top">${leave.reason}</td>
                    <td class="py-3 px-2 align-top text-center">${statusHtml}</td>
                </tr>
            `);
        });

        $('#leave-details-modal').removeClass('hidden').css('display', 'flex');
    }

    function closeLeaveDetailsModal() {
        $('#leave-details-modal').addClass('hidden').css('display', 'none');
    }

    function printCurrentTeacherDetails() {
        const teacherId = $('#leave-details-modal').data('currentTeacherId');
        if (!teacherId) return;

        const groupedLeaves = $('#leave-summary-preview-body').data('leavesData') || [];
        const group = groupedLeaves.find(g => g.teacherId === teacherId);
        if (!group) return;

        const type = $('#leave-summary-type').val();
        let dateVal = '';
        if (type === 'daily') dateVal = $('#leave-summary-date').val();
        else dateVal = $('#leave-summary-month').val();
        
        let reportHeaderDate = '';
        if (type === 'daily') {
            reportHeaderDate = formatDateThai(dateVal);
        } else {
            const [year, month] = dateVal.split('-');
            reportHeaderDate = new Date(year, month - 1, 1).toLocaleDateString('th-TH', { month: 'long', year: 'numeric' });
        }

        const getSetting = (key, defaultVal = '') => appData.settings?.find(st => st.key === key)?.value || defaultVal;
        const schoolLogoId = getSetting('schoolLogoId', '');
        const schoolName = getSetting('schoolName', 'โรงเรียนบ้านประถมศึกษา');
        const departmentName = getSetting('departmentName', 'สำนักงานเขตพื้นที่การศึกษาประถมศึกษา');
        const academicHeadName = getSetting('academicHeadName', 'นางสาวรุ่งนภา สุธา');
        const directorName = getSetting('directorName', 'นายประการณ์ จันพุฒ');

        const renderHtml = (logoBase64) => {
            const sortedLeaves = [...group.originalLeaves].sort((a, b) => new Date(a.leaveDate) - new Date(b.leaveDate));
            let tbodyHtml = '';
            sortedLeaves.forEach((leave, i) => {
                const statusText = leave.status === 'pending' ? 'รอดำเนินการ' : 'จัดสอนแทนแล้ว';
                tbodyHtml += `
                    <tr>
                        <td style="border: 1px solid #000; padding: 6px; text-align: center;">${i + 1}</td>
                        <td style="border: 1px solid #000; padding: 6px;">${formatDateThai(leave.leaveDate)}</td>
                        <td style="border: 1px solid #000; padding: 6px;">${leave.reason}</td>
                        <td style="border: 1px solid #000; padding: 6px; text-align: center;">${statusText}</td>
                    </tr>
                `;
            });

            const html = `
                <div style="page-break-after: auto;">
                    <table style="width: 100%; border-collapse: collapse; border: none;">
                        <thead>
                            <tr>
                                <td colspan="4" style="border: none; text-align: center; padding-bottom: 15px;">
                                    ${logoBase64 ? '<img src="' + logoBase64 + '" style="height: 60px; display: block; margin: 0 auto 10px auto;">' : ''}
                                    <div style="font-size: 18pt; font-weight: 700; line-height: 1.2; margin: 0;">${schoolName}</div>
                                    <div style="font-size: 16pt; font-weight: 600; line-height: 1.2; margin: 0;">${departmentName}</div>
                                    <div style="font-size: 16pt; font-weight: 600; line-height: 1.2; margin: 0; margin-top: 10px;">รายละเอียดการลา - ${group.teacherName}</div>
                                    <div style="font-size: 14pt; font-weight: 400; line-height: 1.2; margin: 0;">ประจำ${type === 'daily' ? 'วันที่' : 'เดือน'} ${reportHeaderDate}</div>
                                </td>
                            </tr>
                            <tr>
                                <th style="width: 10%; border: 1px solid #000; padding: 6px; background-color: #f0f0f0; font-weight: 600; text-align: center; font-size: 14pt;">ลำดับ</th>
                                <th style="width: 25%; border: 1px solid #000; padding: 6px; background-color: #f0f0f0; font-weight: 600; text-align: center; font-size: 14pt;">วันที่ลา</th>
                                <th style="width: 45%; border: 1px solid #000; padding: 6px; background-color: #f0f0f0; font-weight: 600; text-align: center; font-size: 14pt;">เหตุผลการลา</th>
                                <th style="width: 20%; border: 1px solid #000; padding: 6px; background-color: #f0f0f0; font-weight: 600; text-align: center; font-size: 14pt;">สถานะ</th>
                            </tr>
                        </thead>
                        <tbody>
                            ${tbodyHtml}
                        </tbody>
                    </table>
                    <table style="width: 100%; border-collapse: collapse; margin-top: 40px; font-size: 14pt; line-height: 1.2; border: none; page-break-inside: avoid;">
                        <tr>
                            <td style="width: 50%; text-align: center; border: none; padding-top: 30px;">
                                <div>ลงชื่อ ...........................................................</div>
                                <div style="margin-top: 5px;">( ${academicHeadName} )</div>
                                <div style="margin-top: 5px;">หัวหน้าวิชาการ</div>
                            </td>
                            <td style="width: 50%; text-align: center; border: none; padding-top: 30px;">
                                <div>ลงชื่อ ...........................................................</div>
                                <div style="margin-top: 5px;">( ${directorName} )</div>
                                <div style="margin-top: 5px;">ผู้อำนวยการโรงเรียน</div>
                            </td>
                        </tr>
                    </table>
                </div>
            `;

            const printContent = `
                <html>
                <head>
                    <title>รายละเอียดการลา - ${group.teacherName}</title>
                    <link href="https://fonts.googleapis.com/css2?family=Sarabun:wght@400;500;600;700&display=swap" rel="stylesheet" id="sarabun-font">
                    <style>
                        body { font-family: 'Sarabun', sans-serif; font-size: 14pt; color: #000; margin: 0; padding: 20px; }
                        @media print {
                            @page { size: A4 portrait; margin: 20mm 15mm; }
                            body { -webkit-print-color-adjust: exact; padding: 0; }
                        }
                    </style>
                </head>
                <body>
                    ${html}
                </body>
                </html>
            `;

            const printWindow = window.open('', '_blank');
            printWindow.document.write(printContent);
            printWindow.document.close();
            printWindow.focus();

            let fontLoaded = false;
            printWindow.document.getElementById('sarabun-font').addEventListener('load', () => { fontLoaded = true; });
            
            setTimeout(() => {
                printWindow.print();
                printWindow.addEventListener('afterprint', () => { printWindow.close(); });
            }, 1000); 
        };

        if (schoolLogoId && schoolLogoId.trim() !== '') {
            showLoading("กำลังเตรียมเอกสาร...");
            google.script.run
                .withSuccessHandler(res => {
                    hideLoading();
                    renderHtml(res && res.status === 'success' ? res.base64 : '');
                })
                .withFailureHandler(err => {
                    hideLoading();
                    renderHtml('');
                })
                .getLogoBase64(schoolLogoId);
        } else {
            renderHtml(null);
        }
    }
    // --- END LEAVE SYSTEM FUNCTIONS ---


    // --- MODAL & CRUD OPERATIONS ---
    function openModal(key, itemId = null) {
        const config = listManagementConfig[key];
        const item = itemId ? appData[config.dataKey].find(i => i.id === itemId) : null;
        $('#item-form')[0].reset();
        $('#item-form').validate().resetForm();
        $('#item-id').val(itemId || '');
        $('#modal-data-key').val(key);
        $('#modal-title').text(item ? `แก้ไขข้อมูล` : `เพิ่มข้อมูลใหม่`);
        const $fields = $('#modal-fields').empty();
        config.fields.forEach(field => {
            let value = item ? item[field.id] : '';
            if (key === 'users' && item && field.id === 'primaryLearningAreaId') {
                const teacher = appData.teachers.find(t => t.id === item.teacherId);
                value = teacher ? teacher.primaryLearningAreaId : '';
            }
            if (key === 'users' && item && field.id === 'gradeLevels') {
                const teacher = appData.teachers.find(t => t.id === item.teacherId);
                value = teacher ? teacher.gradeLevels : '';
            }
            if (key === 'users' && item && field.id === 'shopDutyDays') {
                const teacher = appData.teachers.find(t => t.id === item.teacherId);
                value = teacher ? teacher.shopDutyDays : '';
            }
            let fieldHtml = `<div class="mb-4" id="field-container-${field.id}"><label for="modal-${field.id}" class="block text-navy-muted text-sm font-bold mb-2">${field.label}:</label>`;
            if (field.type === 'select') {
                fieldHtml += `<select id="modal-${field.id}" name="${field.id}" class="w-full py-2 px-3" ${field.required ? 'required' : ''}>`;
                let options = field.options;
                if (key === 'subjects' && field.id === 'learningAreaId') options = appData.learningAreas.map(la => ({ value: la.id, text: la.name }));
                if (key === 'subjects' && field.id === 'level') {
                    const existingLevels = [...new Set(appData.subjects.map(s => s.level).filter(Boolean))];
                    const extraLevels = existingLevels.filter(lv => !STANDARD_GRADE_LEVELS.includes(lv)).sort();
                    options = [...STANDARD_GRADE_LEVELS, ...extraLevels].map(lv => ({ value: lv, text: lv }));
                }
                if (key === 'classrooms' && field.id === 'homeroomTeacherId') options = [{ value: '', text: '-- ไม่กำหนด --' }, ...appData.teachers.map(t => ({ value: t.id, text: t.name }))];
                if (key === 'users' && field.id === 'primaryLearningAreaId') options = [{ value: '', text: '-- ไม่กำหนด --' }, ...appData.learningAreas.map(la => ({ value: la.id, text: la.name }))];
                if (key === 'substitutions' && field.id === 'substituteTeacherId') {
                    options = appData.teachers.map(t => ({ value: t.id, text: t.name }));
                }
                options.forEach(opt => {
                    fieldHtml += `<option value="${opt.value}" ${value == opt.value ? 'selected' : ''}>${opt.text}</option>`;
                });
                fieldHtml += `</select>`;
            } else if (field.type === 'textarea') {
                fieldHtml += `<textarea id="modal-${field.id}" name="${field.id}" rows="3" class="w-full py-2 px-3" ${field.required ? 'required' : ''}>${value || ''}</textarea>`;
            } else if (field.type === 'checkboxgroup') {
                let options = field.options;
                if (key === 'users' && field.id === 'gradeLevels') {
                    // รายการระดับชั้นมาตรฐาน (รวมอนุบาล) + ระดับชั้นอื่นๆ ที่มีการตั้งไว้ในข้อมูลวิชาแล้ว (เผื่อมีระดับชั้นกำหนดเองเพิ่มเติม)
                    const subjectLevels = [...new Set(appData.subjects.map(s => s.level).filter(Boolean))];
                    const extraLevels = subjectLevels.filter(lv => !STANDARD_GRADE_LEVELS.includes(lv)).sort();
                    options = [...STANDARD_GRADE_LEVELS, ...extraLevels].map(lv => ({ value: lv, text: lv }));
                }
                const selectedValues = (value || '').toString().split(',').map(v => v.trim()).filter(Boolean);
                fieldHtml += `<div id="modal-${field.id}" class="grid grid-cols-3 sm:grid-cols-4 gap-2 bg-navy-card p-3 rounded-md border border-navy-light/50">`;
                if (options.length === 0) {
                    fieldHtml += `<span class="text-navy-muted text-xs col-span-full">ยังไม่มีข้อมูลระดับชั้น (เพิ่มวิชาพร้อมระบุระดับชั้นก่อน)</span>`;
                }
                options.forEach(opt => {
                    const checked = selectedValues.includes(String(opt.value)) ? 'checked' : '';
                    fieldHtml += `<label class="flex items-center space-x-2 text-sm text-navy-light cursor-pointer">
                        <input type="checkbox" class="grade-level-checkbox form-checkbox rounded" value="${opt.value}" ${checked}>
                        <span>${opt.text}</span>
                    </label>`;
                });
                fieldHtml += `</div>`;
            }
            else {
                fieldHtml += `<input type="${field.type}" id="modal-${field.id}" name="${field.id}" class="w-full py-2 px-3" value="${value || ''}" placeholder="${field.placeholder || ''}" ${field.required ? 'required' : ''}>`;
            }
            fieldHtml += `</div>`;
            $fields.append(fieldHtml);
        });
        if (key === 'users') {
            const roleSelect = $('#modal-role');
            const toggleTeacherFields = () => {
                const forRoleFields = config.fields.filter(f => f.forRole);
                const rolesWithTeacherRecord = ['teacher', 'academic_head', 'personnel_head', 'admin'];
                if (rolesWithTeacherRecord.includes(roleSelect.val())) {
                    forRoleFields.forEach(f => $(`#field-container-${f.id}`).show());
                } else {
                    forRoleFields.forEach(f => $(`#field-container-${f.id}`).hide());
                }
            };
            toggleTeacherFields();
            roleSelect.on('change', toggleTeacherFields);
        }
        $('#item-form').off('submit').on('submit', (e) => { e.preventDefault(); if (!$('#item-form').valid()) return; saveItem(); });
        $('#item-modal').removeClass('hidden');
    }

    function closeModal() { $('#item-modal').addClass('hidden'); }

    function saveItem() {
        const key = $('#modal-data-key').val();
        const config = listManagementConfig[key];
        const id = $('#item-id').val();
        let formData = { id: id };
        config.fields.forEach(field => {
            if (field.type === 'checkboxgroup') {
                const checked = $(`#modal-${field.id} .grade-level-checkbox:checked`).map(function () { return $(this).val(); }).get();
                formData[field.id] = checked.join(',');
            } else {
                formData[field.id] = $(`#modal-${field.id}`).val();
            }
        });
        // สำคัญ: ต้องส่ง teacherId เดิมกลับไปด้วยเสมอตอนแก้ไขผู้ใช้ที่มีข้อมูลครูผูกอยู่แล้ว
        // ไม่งั้น saveUserAndTeacher ฝั่ง Server จะเข้าใจว่ายังไม่มีข้อมูลครู แล้วสร้างระเบียนครูใหม่ซ้ำซ้อนทุกครั้งที่บันทึก
        // ทำให้ตารางสอน/ระดับชั้น/เวรที่เคยกรอกไว้ "หลุด" ไปอยู่กับครูคนเก่าที่ถูกทิ้งร้าง
        if (key === 'users') {
            const existingUser = appData.users.find(u => u.id === id);
            if (existingUser && existingUser.teacherId) {
                formData.teacherId = existingUser.teacherId;
            }
        }

        showLoading("กำลังบันทึกข้อมูล...");
        google.script.run
            .withSuccessHandler(response => {
                handleBackendResponse(response, (res) => {
                    Swal.fire('สำเร็จ!', 'บันทึกข้อมูลเรียบร้อย', 'success');
                    closeModal();
                    const updatedItem = res.item;
                    const itemIndex = appData[key].findIndex(i => i.id === updatedItem.id);
                    if (itemIndex > -1) {
                        appData[key][itemIndex] = updatedItem;
                    } else {
                        appData[key].push(updatedItem);
                    }
                    if (key === 'substitutions') {
                        renderAllSubstitutionsTable();
                    } else {
                        renderListManagement(key);
                    }
                });
            })
            .withFailureHandler(handleBackendFailure)
            .saveItem(key, formData, getSessionToken());
    }

    function deleteItem(key, id) {
        Swal.fire({ title: 'คุณแน่ใจหรือไม่?', text: "ข้อมูลจะถูกลบอย่างถาวร!", icon: 'warning', showCancelButton: true, confirmButtonText: 'ใช่, ลบเลย!', cancelButtonText: 'ยกเลิก' }).then((result) => {
            if (result.isConfirmed) {
                showLoading("กำลังลบข้อมูล...");
                google.script.run
                    .withSuccessHandler(response => {
                        handleBackendResponse(response, (res) => {
                            Swal.fire('ลบแล้ว!', 'ข้อมูลถูกลบเรียบร้อย', 'success');
                            appData[key] = appData[key].filter(i => i.id !== res.deletedId);
                            if (key === 'substitutions') {
                                renderAllSubstitutionsTable();
                            } else {
                                renderListManagement(key);
                            }
                        });
                    })
                    .withFailureHandler(handleBackendFailure)
                    .deleteItem(key, id, getSessionToken());
            }
        });
    }

    // --- PAGE/SECTION SPECIFIC FUNCTIONS ---

    function updateDashboard() {
        const dashboardContainer = $('#dashboard').empty();
        if (currentRole === 'teacher') {
            dashboardContainer.html(generateTeacherDashboard());
        } else if (currentRole === 'personnel_head') {
            dashboardContainer.html(generatePersonnelDashboard());
            $('#dashboard-personnel-staff-count').text(appData.teachers.length);
            const today = new Date().toISOString().split('T')[0];
            const leavesToday = (appData.leaves || []).filter(l => l.leaveDate === today);
            const uniqueTeachersOnLeaveToday = new Set(leavesToday.map(l => l.teacherId)).size;
            $('#dashboard-personnel-leaves-today').text(uniqueTeachersOnLeaveToday);
            const pendingLeaveCount = (appData.leaves || []).filter(l => l.status === 'pending').length;
            $('#dashboard-personnel-leaves-pending').text(pendingLeaveCount);
            const thisMonth = today.substring(0, 7);
            const leavesThisMonth = (appData.leaves || []).filter(l => l.leaveDate && l.leaveDate.startsWith(thisMonth) && l.leaveType !== 'ไปราชการ').length;
            $('#dashboard-personnel-leaves-month').text(leavesThisMonth);
            renderMonthlyStatsChart();
        } else {
            dashboardContainer.html(generateAdminDashboard());
            $('#dashboard-teacher-count').text(appData.teachers.length);
            $('#dashboard-subject-count').text(appData.subjects.length);
            $('#dashboard-classroom-count').text(appData.classrooms.length);
            const today = new Date().toISOString().split('T')[0];
            const todaySubstitutions = appData.substitutions.filter(sub => sub.date === today).length;
            $('#dashboard-today-substitutions').text(todaySubstitutions);
            // สรุปข้อมูลการลาแบบรวดเร็ว: จำนวนคนลาวันนี้ / จำนวนที่รอดำเนินการ
            const leavesToday = (appData.leaves || []).filter(l => l.leaveDate === today);
            const uniqueTeachersOnLeaveToday = new Set(leavesToday.map(l => l.teacherId)).size;
            $('#dashboard-leaves-today').text(uniqueTeachersOnLeaveToday);
            const pendingLeaveCount = (appData.leaves || []).filter(l => l.status === 'pending').length;
            $('#dashboard-leaves-pending').text(pendingLeaveCount);
            renderMonthlyStatsChart();
        }
    }

    function generatePersonnelDashboard() {
        const today = new Date().toLocaleDateString('th-TH', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
        return `
            <!-- Welcome Banner -->
            <div class="mb-8 relative overflow-hidden rounded-3xl bg-gradient-to-r from-pink-600 via-rose-600 to-purple-600 shadow-xl p-8 md:p-10 text-white">
                <div class="relative z-10">
                    <h2 class="text-3xl md:text-4xl font-bold mb-3">ยินดีต้อนรับสู่ระบบจัดครูสอนแทน 👋</h2>
                    <p class="text-pink-100 opacity-90 text-lg">วันนี้คือ ${today} ภาพรวมงานบุคลากรของวันนี้เป็นอย่างไรบ้าง?</p>
                </div>
                <!-- Decorative background shapes -->
                <div class="absolute top-0 right-0 -mr-8 -mt-8 w-64 h-64 rounded-full bg-white opacity-10 blur-3xl"></div>
                <div class="absolute bottom-0 right-32 -mb-8 w-40 h-40 rounded-full bg-rose-300 opacity-20 blur-2xl"></div>
                <div class="absolute top-1/2 left-1/2 w-96 h-96 bg-purple-400 opacity-20 rounded-full blur-3xl transform -translate-x-1/2 -translate-y-1/2"></div>
            </div>

            <div class="flex items-center justify-between mb-6">
                <h3 class="text-2xl font-semibold text-navy-light border-l-4 border-pink-500 pl-4">ภาพรวมงานบุคลากร</h3>
            </div>

            <!-- Stats Grid -->
            <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 mb-8">
                <!-- Card 1: บุคลากรทั้งหมด -->
                <div class="group relative bg-navy-card rounded-2xl p-6 shadow-lg hover:shadow-2xl hover:-translate-y-2 transition-all duration-300 border border-navy-light overflow-hidden flex flex-col justify-between h-40 cursor-default">
                    <div class="absolute right-[-10%] top-[-10%] text-blue-500 opacity-5 group-hover:opacity-10 group-hover:scale-110 transition-all duration-500">
                        <i class="fa-solid fa-users text-9xl"></i>
                    </div>
                    <div class="flex justify-between items-start z-10">
                        <div class="w-14 h-14 rounded-xl bg-gradient-to-br from-blue-400 to-blue-600 flex items-center justify-center text-white shadow-lg shadow-blue-500/30">
                            <i class="fa-solid fa-users text-2xl"></i>
                        </div>
                    </div>
                    <div class="z-10 mt-auto">
                        <p class="text-navy-muted text-sm font-medium mb-1">จำนวนบุคลากรทั้งหมด</p>
                        <h4 id="dashboard-personnel-staff-count" class="text-3xl font-bold text-navy-light tracking-tight">0</h4>
                    </div>
                </div>

                <!-- Card 2: คนลาวันนี้ -->
                <div class="group relative bg-navy-card rounded-2xl p-6 shadow-lg hover:shadow-2xl hover:-translate-y-2 transition-all duration-300 border border-navy-light overflow-hidden flex flex-col justify-between h-40 cursor-default">
                    <div class="absolute right-[-10%] top-[-10%] text-pink-500 opacity-5 group-hover:opacity-10 group-hover:scale-110 transition-all duration-500">
                        <i class="fa-solid fa-user-clock text-9xl"></i>
                    </div>
                    <div class="flex justify-between items-start z-10">
                        <div class="w-14 h-14 rounded-xl bg-gradient-to-br from-pink-400 to-pink-600 flex items-center justify-center text-white shadow-lg shadow-pink-500/30">
                            <i class="fa-solid fa-user-clock text-2xl"></i>
                        </div>
                    </div>
                    <div class="z-10 mt-auto">
                        <p class="text-navy-muted text-sm font-medium mb-1">คนลาวันนี้</p>
                        <h4 id="dashboard-personnel-leaves-today" class="text-3xl font-bold text-navy-light tracking-tight">0</h4>
                    </div>
                </div>

                <!-- Card 3: การลารอดำเนินการ -->
                <div class="group relative bg-navy-card rounded-2xl p-6 shadow-lg hover:shadow-2xl hover:-translate-y-2 transition-all duration-300 border border-navy-light overflow-hidden flex flex-col justify-between h-40 cursor-default">
                    <div class="absolute right-[-10%] top-[-10%] text-yellow-500 opacity-5 group-hover:opacity-10 group-hover:scale-110 transition-all duration-500">
                        <i class="fa-solid fa-hourglass-half text-9xl"></i>
                    </div>
                    <div class="flex justify-between items-start z-10">
                        <div class="w-14 h-14 rounded-xl bg-gradient-to-br from-yellow-400 to-yellow-600 flex items-center justify-center text-white shadow-lg shadow-yellow-500/30">
                            <i class="fa-solid fa-hourglass-half text-2xl"></i>
                        </div>
                    </div>
                    <div class="z-10 mt-auto">
                        <p class="text-navy-muted text-sm font-medium mb-1">การลารอดำเนินการ</p>
                        <h4 id="dashboard-personnel-leaves-pending" class="text-3xl font-bold text-navy-light tracking-tight">0</h4>
                    </div>
                </div>

                <!-- Card 4: ลาสะสมเดือนนี้ -->
                <div class="group relative bg-navy-card rounded-2xl p-6 shadow-lg hover:shadow-2xl hover:-translate-y-2 transition-all duration-300 border border-navy-light overflow-hidden flex flex-col justify-between h-40 cursor-default">
                    <div class="absolute right-[-10%] top-[-10%] text-purple-500 opacity-5 group-hover:opacity-10 group-hover:scale-110 transition-all duration-500">
                        <i class="fa-solid fa-calendar-check text-9xl"></i>
                    </div>
                    <div class="flex justify-between items-start z-10">
                        <div class="w-14 h-14 rounded-xl bg-gradient-to-br from-purple-400 to-purple-600 flex items-center justify-center text-white shadow-lg shadow-purple-500/30">
                            <i class="fa-solid fa-calendar-check text-2xl"></i>
                        </div>
                    </div>
                    <div class="z-10 mt-auto">
                        <p class="text-navy-muted text-sm font-medium mb-1">ลาสะสมเดือนนี้</p>
                        <h4 id="dashboard-personnel-leaves-month" class="text-3xl font-bold text-navy-light tracking-tight">0</h4>
                    </div>
                </div>
            </div>

            <!-- Quick Actions -->
            <div class="grid grid-cols-1 md:grid-cols-2 gap-6">
                <!-- Action 1 -->
                <div class="bg-gradient-to-br from-navy-card to-navy-main p-6 rounded-2xl border border-navy-light shadow-lg flex items-center group cursor-pointer hover:border-blue-500/50 transition-colors" onclick="showSection('leave-manage', document.querySelector('[data-target=leave-manage-personnel]'))">
                    <div class="bg-blue-500/10 p-5 rounded-2xl mr-6 group-hover:bg-blue-500/20 transition-colors">
                        <i class="fa-solid fa-clipboard-check text-4xl text-blue-400"></i>
                    </div>
                    <div>
                        <h4 class="text-xl font-bold text-navy-light mb-1">จัดการการลาด่วน</h4>
                        <p class="text-sm text-navy-muted mb-3">ตรวจสอบและยืนยันคำขอลาที่รอดำเนินการ</p>
                        <span class="text-sm text-blue-400 font-medium flex items-center">ไปจัดการการลา <i class="fa-solid fa-arrow-right ml-2 text-xs group-hover:translate-x-1 transition-transform"></i></span>
                    </div>
                </div>

                <!-- Action 2 -->
                <div class="bg-gradient-to-br from-navy-card to-navy-main p-6 rounded-2xl border border-navy-light shadow-lg flex items-center group cursor-pointer hover:border-orange-500/50 transition-colors" onclick="showSection('print-leave-summary', document.querySelector('[data-target=print-leave-summary]'))">
                    <div class="bg-orange-500/10 p-5 rounded-2xl mr-6 group-hover:bg-orange-500/20 transition-colors">
                        <i class="fa-solid fa-file-pdf text-4xl text-orange-400"></i>
                    </div>
                    <div>
                        <h4 class="text-xl font-bold text-navy-light mb-1">พิมพ์สรุปการลา</h4>
                        <p class="text-sm text-navy-muted mb-3">สร้างและพิมพ์รายงานสรุปการลาประจำวัน/เดือน</p>
                        <span class="text-sm text-orange-400 font-medium flex items-center">พิมพ์เอกสาร <i class="fa-solid fa-arrow-right ml-2 text-xs group-hover:translate-x-1 transition-transform"></i></span>
                    </div>
                </div>
            </div>

            <!-- Monthly Statistics -->
            <div class="mt-8 bg-navy-card rounded-2xl p-6 border border-navy-light shadow-lg">
                <h3 class="text-xl font-bold text-navy-light mb-4">สถิติการลาและการสอนแทนประจำปี (รายเดือน)</h3>
                <div class="h-80">
                    <canvas id="monthlyStatsChart"></canvas>
                </div>
            </div>
        `;
    }

    function generateAdminDashboard() {
        const today = new Date().toLocaleDateString('th-TH', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
        return `
            <!-- Welcome Banner -->
            <div class="mb-8 relative overflow-hidden rounded-3xl bg-gradient-to-r from-blue-600 via-indigo-600 to-purple-600 shadow-xl p-8 md:p-10 text-white">
                <div class="relative z-10">
                    <h2 class="text-3xl md:text-4xl font-bold mb-3">ยินดีต้อนรับสู่ระบบจัดครูสอนแทน 👋</h2>
                    <p class="text-blue-100 opacity-90 text-lg">วันนี้คือ ${today} พร้อมสำหรับการจัดการแล้วหรือยัง?</p>
                </div>
                <!-- Decorative background shapes -->
                <div class="absolute top-0 right-0 -mr-8 -mt-8 w-64 h-64 rounded-full bg-white opacity-10 blur-3xl"></div>
                <div class="absolute bottom-0 right-32 -mb-8 w-40 h-40 rounded-full bg-blue-300 opacity-20 blur-2xl"></div>
                <div class="absolute top-1/2 left-1/2 w-96 h-96 bg-purple-400 opacity-20 rounded-full blur-3xl transform -translate-x-1/2 -translate-y-1/2"></div>
            </div>

            <div class="flex items-center justify-between mb-6">
                <h3 class="text-2xl font-semibold text-navy-light border-l-4 border-indigo-500 pl-4">ภาพรวมระบบ</h3>
            </div>

            <!-- Stats Grid -->
            <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-6 mb-8">
                <!-- Card 1 -->
                <div class="group relative bg-navy-card rounded-2xl p-6 shadow-lg hover:shadow-2xl hover:-translate-y-2 transition-all duration-300 border border-navy-light overflow-hidden flex flex-col justify-between h-40 cursor-default">
                    <div class="absolute right-[-10%] top-[-10%] text-blue-500 opacity-5 group-hover:opacity-10 group-hover:scale-110 transition-all duration-500">
                        <i class="fa-solid fa-chalkboard-user text-9xl"></i>
                    </div>
                    <div class="flex justify-between items-start z-10">
                        <div class="w-14 h-14 rounded-xl bg-gradient-to-br from-blue-400 to-blue-600 flex items-center justify-center text-white shadow-lg shadow-blue-500/30">
                            <i class="fa-solid fa-chalkboard-user text-2xl"></i>
                        </div>
                    </div>
                    <div class="z-10 mt-auto">
                        <p class="text-navy-muted text-sm font-medium mb-1">จำนวนครูทั้งหมด</p>
                        <h4 id="dashboard-teacher-count" class="text-3xl font-bold text-navy-light tracking-tight">0</h4>
                    </div>
                </div>

                <!-- Card 2 -->
                <div class="group relative bg-navy-card rounded-2xl p-6 shadow-lg hover:shadow-2xl hover:-translate-y-2 transition-all duration-300 border border-navy-light overflow-hidden flex flex-col justify-between h-40 cursor-default">
                    <div class="absolute right-[-10%] top-[-10%] text-emerald-500 opacity-5 group-hover:opacity-10 group-hover:scale-110 transition-all duration-500">
                        <i class="fa-solid fa-book text-9xl"></i>
                    </div>
                    <div class="flex justify-between items-start z-10">
                        <div class="w-14 h-14 rounded-xl bg-gradient-to-br from-emerald-400 to-emerald-600 flex items-center justify-center text-white shadow-lg shadow-emerald-500/30">
                            <i class="fa-solid fa-book text-2xl"></i>
                        </div>
                    </div>
                    <div class="z-10 mt-auto">
                        <p class="text-navy-muted text-sm font-medium mb-1">จำนวนวิชาทั้งหมด</p>
                        <h4 id="dashboard-subject-count" class="text-3xl font-bold text-navy-light tracking-tight">0</h4>
                    </div>
                </div>

                <!-- Card 3 -->
                <div class="group relative bg-navy-card rounded-2xl p-6 shadow-lg hover:shadow-2xl hover:-translate-y-2 transition-all duration-300 border border-navy-light overflow-hidden flex flex-col justify-between h-40 cursor-default">
                    <div class="absolute right-[-10%] top-[-10%] text-amber-500 opacity-5 group-hover:opacity-10 group-hover:scale-110 transition-all duration-500">
                        <i class="fa-solid fa-school text-9xl"></i>
                    </div>
                    <div class="flex justify-between items-start z-10">
                        <div class="w-14 h-14 rounded-xl bg-gradient-to-br from-amber-400 to-amber-600 flex items-center justify-center text-white shadow-lg shadow-amber-500/30">
                            <i class="fa-solid fa-school text-2xl"></i>
                        </div>
                    </div>
                    <div class="z-10 mt-auto">
                        <p class="text-navy-muted text-sm font-medium mb-1">จำนวนห้องเรียน</p>
                        <h4 id="dashboard-classroom-count" class="text-3xl font-bold text-navy-light tracking-tight">0</h4>
                    </div>
                </div>

                <!-- Card 4 -->
                <div class="group relative bg-navy-card rounded-2xl p-6 shadow-lg hover:shadow-2xl hover:-translate-y-2 transition-all duration-300 border border-navy-light overflow-hidden flex flex-col justify-between h-40 cursor-default">
                    <div class="absolute right-[-10%] top-[-10%] text-purple-500 opacity-5 group-hover:opacity-10 group-hover:scale-110 transition-all duration-500">
                        <i class="fa-solid fa-calendar-day text-9xl"></i>
                    </div>
                    <div class="flex justify-between items-start z-10">
                        <div class="w-14 h-14 rounded-xl bg-gradient-to-br from-purple-400 to-purple-600 flex items-center justify-center text-white shadow-lg shadow-purple-500/30">
                            <i class="fa-solid fa-calendar-day text-2xl"></i>
                        </div>
                    </div>
                    <div class="z-10 mt-auto">
                        <p class="text-navy-muted text-sm font-medium mb-1">การสอนแทนวันนี้</p>
                        <h4 id="dashboard-today-substitutions" class="text-3xl font-bold text-navy-light tracking-tight">0</h4>
                    </div>
                </div>

                <!-- Card 5: คนลาวันนี้ -->
                <div class="group relative bg-navy-card rounded-2xl p-6 shadow-lg hover:shadow-2xl hover:-translate-y-2 transition-all duration-300 border border-navy-light overflow-hidden flex flex-col justify-between h-40 cursor-default">
                    <div class="absolute right-[-10%] top-[-10%] text-pink-500 opacity-5 group-hover:opacity-10 group-hover:scale-110 transition-all duration-500">
                        <i class="fa-solid fa-user-clock text-9xl"></i>
                    </div>
                    <div class="flex justify-between items-start z-10">
                        <div class="w-14 h-14 rounded-xl bg-gradient-to-br from-pink-400 to-pink-600 flex items-center justify-center text-white shadow-lg shadow-pink-500/30">
                            <i class="fa-solid fa-user-clock text-2xl"></i>
                        </div>
                    </div>
                    <div class="z-10 mt-auto">
                        <p class="text-navy-muted text-sm font-medium mb-1">คนลาวันนี้</p>
                        <h4 id="dashboard-leaves-today" class="text-3xl font-bold text-navy-light tracking-tight">0</h4>
                    </div>
                </div>

                <!-- Card 6: การลาที่รอดำเนินการ -->
                <div class="group relative bg-navy-card rounded-2xl p-6 shadow-lg hover:shadow-2xl hover:-translate-y-2 transition-all duration-300 border border-navy-light overflow-hidden flex flex-col justify-between h-40 cursor-default">
                    <div class="absolute right-[-10%] top-[-10%] text-yellow-500 opacity-5 group-hover:opacity-10 group-hover:scale-110 transition-all duration-500">
                        <i class="fa-solid fa-hourglass-half text-9xl"></i>
                    </div>
                    <div class="flex justify-between items-start z-10">
                        <div class="w-14 h-14 rounded-xl bg-gradient-to-br from-yellow-400 to-yellow-600 flex items-center justify-center text-white shadow-lg shadow-yellow-500/30">
                            <i class="fa-solid fa-hourglass-half text-2xl"></i>
                        </div>
                    </div>
                    <div class="z-10 mt-auto">
                        <p class="text-navy-muted text-sm font-medium mb-1">การลารอดำเนินการ</p>
                        <h4 id="dashboard-leaves-pending" class="text-3xl font-bold text-navy-light tracking-tight">0</h4>
                    </div>
                </div>
            </div>

            <!-- Quick Actions -->
            <div class="grid grid-cols-1 md:grid-cols-2 gap-6">
                <!-- Action 1 -->
                <div class="bg-gradient-to-br from-navy-card to-navy-main p-6 rounded-2xl border border-navy-light shadow-lg flex items-center group cursor-pointer hover:border-teal-500/50 transition-colors" onclick="showSection('substitutions', document.querySelector('[data-target=substitutions]'))">
                    <div class="bg-teal-500/10 p-5 rounded-2xl mr-6 group-hover:bg-teal-500/20 transition-colors">
                        <i class="fa-solid fa-people-arrows text-4xl text-teal-400"></i>
                    </div>
                    <div>
                        <h4 class="text-xl font-bold text-navy-light mb-1">จัดสอนแทนด่วน</h4>
                        <p class="text-sm text-navy-muted mb-3">จัดการตารางให้ครูที่ขาดสอนวันนี้</p>
                        <span class="text-sm text-teal-400 font-medium flex items-center">เริ่มจัดสอนแทน <i class="fa-solid fa-arrow-right ml-2 text-xs group-hover:translate-x-1 transition-transform"></i></span>
                    </div>
                </div>
                
                <!-- Action 2 -->
                <div class="bg-gradient-to-br from-navy-card to-navy-main p-6 rounded-2xl border border-navy-light shadow-lg flex items-center group cursor-pointer hover:border-rose-500/50 transition-colors" onclick="showSection('print-form', document.querySelector('[data-target=print-form]'))">
                    <div class="bg-rose-500/10 p-5 rounded-2xl mr-6 group-hover:bg-rose-500/20 transition-colors">
                        <i class="fa-solid fa-print text-4xl text-rose-400"></i>
                    </div>
                    <div>
                        <h4 class="text-xl font-bold text-navy-light mb-1">พิมพ์ใบสอนแทน</h4>
                        <p class="text-sm text-navy-muted mb-3">ตรวจสอบและพิมพ์เอกสารการสอนแทน</p>
                        <span class="text-sm text-rose-400 font-medium flex items-center">พิมพ์เอกสาร <i class="fa-solid fa-arrow-right ml-2 text-xs group-hover:translate-x-1 transition-transform"></i></span>
                    </div>
                </div>
            </div>

            <!-- Monthly Statistics -->
            <div class="mt-8 bg-navy-card rounded-2xl p-6 border border-navy-light shadow-lg">
                <h3 class="text-xl font-bold text-navy-light mb-4">สถิติการลาและการสอนแทนประจำปี (รายเดือน)</h3>
                <div class="h-80">
                    <canvas id="monthlyStatsChart"></canvas>
                </div>
            </div>
        `;
    }

    function renderMonthlyStatsChart() {
        const ctx = document.getElementById('monthlyStatsChart');
        if (!ctx) return;

        const monthlyStats = {};
        const months = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
        const currentYear = new Date().getFullYear();

        for (let i = 0; i < 12; i++) {
            monthlyStats[i] = { leaves: 0, substitutions: 0 };
        }

        (appData.leaves || []).forEach(leave => {
            if (!leave.leaveDate) return;
            const date = new Date(leave.leaveDate);
            if (date.getFullYear() === currentYear) {
                monthlyStats[date.getMonth()].leaves++;
            }
        });

        (appData.substitutions || []).forEach(sub => {
            if (!sub.date) return;
            const date = new Date(sub.date);
            if (date.getFullYear() === currentYear) {
                monthlyStats[date.getMonth()].substitutions++;
            }
        });

        const labels = months;
        const leaveData = Object.values(monthlyStats).map(s => s.leaves);
        const subData = Object.values(monthlyStats).map(s => s.substitutions);

        const textColor = $('html').hasClass('light-mode') ? '#1e293b' : '#e2e8f0';
        const gridColor = $('html').hasClass('light-mode') ? 'rgba(100, 116, 139, 0.1)' : 'rgba(148, 163, 184, 0.2)';

        if (window.monthlyStatsChartInstance) {
            window.monthlyStatsChartInstance.destroy();
        }

        window.monthlyStatsChartInstance = new Chart(ctx, {
            type: 'bar',
            data: {
                labels: labels,
                datasets: [
                    {
                        label: 'จำนวนการลา (ครั้ง)',
                        data: leaveData,
                        backgroundColor: 'rgba(239, 68, 68, 0.7)',
                        borderColor: 'rgb(239, 68, 68)',
                        borderWidth: 1
                    },
                    {
                        label: 'จำนวนการสอนแทน (คาบ)',
                        data: subData,
                        backgroundColor: 'rgba(14, 165, 233, 0.7)',
                        borderColor: 'rgb(14, 165, 233)',
                        borderWidth: 1
                    }
                ]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                    legend: { labels: { color: textColor } }
                },
                scales: {
                    x: { ticks: { color: textColor }, grid: { color: gridColor } },
                    y: { ticks: { color: textColor, stepSize: 1 }, grid: { color: gridColor } }
                }
            }
        });
    }

    function generateTeacherDashboard() {
        const today = new Date();
        const todayDateString = today.toISOString().split('T')[0];
        const todayDay = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'][today.getDay()];
        const myTodaysSubs = appData.substitutions.filter(s => s.substituteTeacherId === currentUser.teacherId && s.date === todayDateString);
        const myTodaysSchedule = appData.schedules.filter(s => s.teacherId === currentUser.teacherId && s.day === todayDay);
        let scheduleHtml = myTodaysSchedule.map(s => {
            const subject = appData.subjects.find(sub => sub.id === s.subjectId);
            const classroom = appData.classrooms.find(c => c.id === s.classroomId);
            return `<div class="p-3 bg-navy-main rounded-lg flex items-center gap-4"><span class="font-bold text-lg w-12 text-center text-navy-accent">${s.period}.</span><div><p class="font-semibold text-navy-light">${subject?.name || 'N/A'}</p><p class="text-sm text-navy-muted">${classroom?.name || 'N/A'}</p></div></div>`;
        }).join('');
        let subsHtml = myTodaysSubs.map(s => {
            const subject = appData.subjects.find(sub => sub.id === s.subjectId);
            const classroom = appData.classrooms.find(c => c.id === s.classroomId);
            const absentTeacher = appData.teachers.find(t => t.id === s.absentTeacherId);
            return `<div class="p-3 bg-teal-500/10 border-l-4 border-teal-400 rounded-lg flex items-center gap-4"><span class="font-bold text-lg w-12 text-center text-teal-400">${s.period}.</span><div><p class="font-semibold text-teal-400">สอนแทน: ${subject?.name || 'กิจกรรม'}</p><p class="text-sm text-navy-muted">ห้อง ${classroom?.name || 'N/A'} (แทนครู${absentTeacher?.name || 'N/A'})</p></div></div>`;
        }).join('');
        if (!scheduleHtml && !subsHtml) {
            scheduleHtml = `<p class="text-center text-navy-muted p-4">ไม่มีตารางสอนสำหรับวันนี้</p>`;
        }
        return `<h2 class="text-2xl font-semibold text-navy-light mb-4">แดชบอร์ดสำหรับ ${currentUser.displayName}</h2><div class="grid grid-cols-1 lg:grid-cols-2 gap-6"><div class="bg-navy-card p-5 rounded-xl shadow-lg"><h3 class="text-xl font-semibold text-navy-light mb-4 border-b border-navy-light pb-2"><i class="fa-solid fa-calendar-day mr-2 text-indigo-400"></i>ตารางสอนวันนี้</h3><div class="space-y-3">${scheduleHtml}${subsHtml}</div></div><div class="bg-navy-card p-5 rounded-xl shadow-lg"><h3 class="text-xl font-semibold text-navy-light mb-4 border-b border-navy-light pb-2"><i class="fa-solid fa-people-arrows mr-2 text-teal-400"></i>การสอนแทนที่ได้รับมอบหมาย</h3><div class="space-y-3">${createPersonalHistoryTable(appData.substitutions.filter(s => s.substituteTeacherId === currentUser.teacherId), 'substitution')}</div></div></div>`;
    }

    function renderListManagement(key) {
        const config = listManagementConfig[key];
        const state = listManagementState[key] || { currentPage: 1, perPage: 10 };
        const perPage = state.perPage || 10;
        $('#list-title').text(config.title);
        $('#add-new-item-btn').html(`<i class="fa-solid fa-plus mr-2"></i>เพิ่ม${config.title.replace('จัดการข้อมูล', '').replace('จัดการ', '')}`).off('click').on('click', () => openModal(key));
        const importBtn = $('#import-csv-btn');
        const exportBtn = $('#export-csv-btn');
        const fileInput = $('#csv-import-input');
        if (['users', 'subjects', 'classrooms', 'learningAreas'].includes(key)) {
            importBtn.show(); exportBtn.show();
            exportBtn.off('click').on('click', () => exportDataAsCSV(key));
            importBtn.off('click').on('click', () => fileInput.click());
            fileInput.off('change').on('change', (e) => handleCSVImport(e, key));
        } else {
            importBtn.hide(); exportBtn.hide();
        }
        let dataToRender = [...appData[config.dataKey]];

        // Filtering logic here...
        const totalItems = dataToRender.length;
        const totalPages = Math.ceil(totalItems / perPage);
        const startIndex = (state.currentPage - 1) * perPage;
        dataToRender = dataToRender.slice(startIndex, startIndex + perPage);

        const $head = $('#list-table-head').empty();
        let headRow = '<tr>';
        if (key === 'users') headRow += '<th class="py-3 px-2 w-10 text-center" title="ลากเพื่อเรียงลำดับ">↕</th>';
        config.headers.forEach(h => headRow += `<th class="py-3 px-4 text-left">${h}</th>`);
        $head.append(headRow + '</tr>');
        const $body = $('#list-table-body').empty();
        if (dataToRender.length === 0) {
            $body.append(`<tr><td colspan="${config.headers.length + (key === 'users' ? 1 : 0)}" class="py-4 px-4 text-center text-navy-muted">ไม่มีข้อมูล</td></tr>`);
            return;
        }
        dataToRender.forEach(item => {
            const dragAttr = key === 'users' ? `draggable="true" data-user-id="${escapeHtml(item.id)}"` : '';
            const dragHandle = key === 'users' ? `<td class="py-3 px-2 text-center cursor-grab text-navy-muted hover:text-navy-light" title="ลากเพื่อเรียงลำดับ"><i class="fa-solid fa-grip-vertical"></i></td>` : '';
            let row = `<tr class="table-row-hover ${key === 'users' ? 'user-draggable-row' : ''}" ${dragAttr}>${dragHandle}${config.renderRow(item)}`;
            row += `<td class="py-3 px-4 text-center"><div class="flex item-center justify-center space-x-4"><button class="text-sky-400 hover:text-sky-300" title="ดู/แก้ไข" onclick="openModal('${key}', '${item.id}')"><i class="fa-solid fa-pencil"></i></button><button class="text-red-400 hover:text-red-300" title="ลบ" onclick="deleteItem('${key}', '${item.id}')"><i class="fa-solid fa-trash-can"></i></button></div></td></tr>`;
            $body.append(row);
        });
        if (key === 'users') {
            enableUserDragReorder($body);
        }
        renderPagination(key, totalPages, state.currentPage, $('#pagination-container'));
    }

    function enableUserDragReorder($tbody) {
        let draggedRow = null;
        $tbody.find('.user-draggable-row').on('dragstart', function (e) {
            draggedRow = this;
            $(this).addClass('opacity-50');
            e.originalEvent.dataTransfer.effectAllowed = 'move';
        }).on('dragover', function (e) {
            e.preventDefault();
            if (!draggedRow || draggedRow === this) return;
            const rect = this.getBoundingClientRect();
            const mid = rect.top + rect.height / 2;
            if (e.originalEvent.clientY < mid) {
                $(this).before(draggedRow);
            } else {
                $(this).after(draggedRow);
            }
        }).on('dragend', function () {
            $(this).removeClass('opacity-50');
            if (!draggedRow) return;
            draggedRow = null;
            const orderedIds = $tbody.find('.user-draggable-row').map(function () {
                return $(this).attr('data-user-id');
            }).get();
            const mapById = {};
            (appData.users || []).forEach(u => { mapById[u.id] = u; });
            const reordered = orderedIds.map(id => mapById[id]).filter(Boolean);
            (appData.users || []).forEach(u => {
                if (!orderedIds.includes(u.id)) reordered.push(u);
            });
            appData.users = reordered;

            // อัปเดตลำดับ appData.teachers ให้ตรงกันทันที เพื่อให้ Dropdown ทุกหน้าเรียงตามนี้โดยไม่ต้องรีเฟรช
            const tMap = {};
            (appData.teachers || []).forEach(t => { tMap[t.id] = t; });
            const reorderedTeachers = [];
            reordered.forEach(u => {
                if (u.teacherId && tMap[u.teacherId]) {
                    reorderedTeachers.push(tMap[u.teacherId]);
                    delete tMap[u.teacherId];
                }
            });
            (appData.teachers || []).forEach(t => {
                if (tMap[t.id]) reorderedTeachers.push(t);
            });
            appData.teachers = reorderedTeachers;

            google.script.run
                .withSuccessHandler(res => {
                    if (res && res.status === 'success') {
                        Swal.fire({ toast: true, backdrop: false, position: 'top-end', icon: 'success', title: 'บันทึกลำดับผู้ใช้แล้ว', showConfirmButton: false, timer: 1400 });
                    }
                })
                .reorderUsers(orderedIds, getSessionToken());
        });
    }

    function renderPagination(key, totalPages, currentPage, container) {
        container.empty().hide();
        if (totalPages <= 1) return;
        container.show();
        const state = listManagementState[key];
        const createButton = (text, page, disabled = false, active = false) => {
            const btn = $(`<button class="btn text-sm ${active ? 'btn-primary' : 'btn-secondary'} ${disabled ? 'opacity-50 cursor-not-allowed' : ''}" ${disabled ? 'disabled' : ''}>${text}</button>`);
            if (!disabled && !active) {
                btn.on('click', function() {
                    state.currentPage = page;
                    if (key === 'substitutions') renderAllSubstitutionsTable(); else renderListManagement(key);
                });
            }
            return btn;
        };

        const navGroup = $('<div class="flex items-center gap-2"></div>');
        navGroup.append(createButton('<i class="fa-solid fa-angles-left"></i>', 1, currentPage === 1));
        navGroup.append(createButton('<i class="fa-solid fa-angle-left"></i>', currentPage - 1, currentPage === 1));
        navGroup.append(`<span class="px-4 text-sm text-navy-light">หน้า ${currentPage} / ${totalPages}</span>`);
        navGroup.append(createButton('<i class="fa-solid fa-angle-right"></i>', currentPage + 1, currentPage === totalPages));
        navGroup.append(createButton('<i class="fa-solid fa-angles-right"></i>', totalPages, currentPage === totalPages));

        const perPageSelector = `<div><select id="${key}-per-page-select" class="py-1 px-2 text-sm"><option value="10">10</option><option value="20">20</option><option value="50">50</option></select><label for="${key}-per-page-select" class="text-sm text-navy-muted ml-2">รายการต่อหน้า</label></div>`;
        
        container.append(navGroup).append(perPageSelector);
        
        $(`#${key}-per-page-select`).val(state.perPage).off('change').on('change', function () {
            state.perPage = parseInt($(this).val()); 
            state.currentPage = 1;
            if (key === 'substitutions') renderAllSubstitutionsTable(); else renderListManagement(key);
        });
    }
