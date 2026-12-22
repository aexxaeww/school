$(document).ready(function () {
        const savedTheme = localStorage.getItem('theme') || 'dark';
        applyTheme(savedTheme);
        initializeApp();

        $('#login-form').validate({
            submitHandler: function (form) {
                const username = $('#username').val();
                const password = $('#password').val();
                showLoading('กำลังตรวจสอบข้อมูลและเตรียมระบบ...');
                // เรียก checkLogin() ฝั่ง Server ซึ่งคืนค่าทั้ง sessionToken, user และ appData ในรอบเดียว
                // เพื่อไม่ต้องโหลดซ้ำ 2 รอบ และแสดงหน้า Welcome Loader (รูปครูหรือเครื่องหมายถูก + ชื่อครู) แทน popup
                google.script.run
                    .withSuccessHandler(response => {
                        if (response && response.success) {
                            const user = response.user || response.data;
                            if (response.sessionToken) {
                                sessionStorage.setItem('sessionToken', response.sessionToken);
                            }
                            sessionStorage.setItem('loggedInUser', JSON.stringify(user));
                            currentUser = user;
                            currentRole = user.role;

                            showWelcomeLoader(user, 'เข้าสู่ระบบสำเร็จ • กำลังเปิดหน้าหลัก...');

                            if (response.appData) {
                                applyLoadedAppData(response.appData);
                                setTimeout(() => {
                                    hideLoading();
                                }, 650);
                            } else {
                                // กรณีหลังบ้านยังเป็นเวอร์ชันเก่าที่ไม่ได้ส่ง appData มาพร้อมกัน
                                loadAuthenticatedAppData(true);
                            }
                        } else {
                            hideLoading();
                            Swal.fire('ข้อผิดพลาด', (response && response.message) || 'ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง', 'error');
                        }
                    })
                    .withFailureHandler(err => {
                        hideLoading();
                        Swal.fire('การเชื่อมต่อล้มเหลว', `ไม่สามารถติดต่อกับเซิร์ฟเวอร์ได้: ${err.message}`, 'error');
                    })
                    .checkLogin({ username: username, password: password });
            }
        });

        $(document).on('click', '.theme-toggle-btn', function () {
            let currentTheme = localStorage.getItem('theme') || 'dark';
            let newTheme = currentTheme === 'dark' ? 'light' : 'dark';
            localStorage.setItem('theme', newTheme);
            applyTheme(newTheme);
        });

        $('#toggle-login-password').on('click', function () {
            const $pwd = $('#password');
            const isPassword = $pwd.attr('type') === 'password';
            $pwd.attr('type', isPassword ? 'text' : 'password');
            $(this).find('i').toggleClass('fa-eye fa-eye-slash');
        });

        $('#menu-toggle').on('click', function () { $('#sidebar').toggleClass('sidebar-open'); $('#sidebar-backdrop').toggleClass('hidden'); });
        $('#sidebar-backdrop').on('click', function () { $('#sidebar').removeClass('sidebar-open'); $(this).addClass('hidden'); });

        // --- Swipe Gesture for Mobile Sidebar ---
        let touchstartX = 0;
        let touchendX = 0;
        const SWIPE_THRESHOLD = 50;

        document.addEventListener('touchstart', e => {
            touchstartX = e.changedTouches[0].screenX;
        }, { passive: true });

        document.addEventListener('touchend', e => {
            touchendX = e.changedTouches[0].screenX;
            handleSwipe();
        }, { passive: true });

        function handleSwipe() {
            if ($(window).width() >= 768) return; // Only on mobile
            const diff = touchendX - touchstartX;
            const $sidebar = $('#sidebar');
            const $backdrop = $('#sidebar-backdrop');
            
            // Swipe right (open) - only if starting from the left edge (e.g. < 40px)
            if (diff > SWIPE_THRESHOLD && touchstartX < 40) {
                if (!$sidebar.hasClass('sidebar-open')) {
                    $sidebar.addClass('sidebar-open');
                    $backdrop.removeClass('hidden');
                }
            }
            // Swipe left (close)
            if (diff < -SWIPE_THRESHOLD) {
                if ($sidebar.hasClass('sidebar-open')) {
                    $sidebar.removeClass('sidebar-open');
                    $backdrop.addClass('hidden');
                }
            }
        }

        // ลาครึ่งวันใช้ได้เฉพาะลา 1 วัน - ถ้าเลือกช่วงหลายวันให้ปิดตัวเลือกครึ่งวันอัตโนมัติ
        function syncLeavePeriodAvailability() {
            const startDate = $('#leave-start-date').val();
            const endDate = $('#leave-end-date').val();
            const $periodSelect = $('#leave-period-select');
            if (startDate && endDate && startDate !== endDate) {
                $periodSelect.val('full').prop('disabled', true);
            } else {
                $periodSelect.prop('disabled', false);
            }
        }
        $('#leave-start-date, #leave-end-date').on('change', syncLeavePeriodAvailability);

        $('#leave-request-form').on('submit', function(e) {
            e.preventDefault();
            const startDate = $('#leave-start-date').val();
            const endDate = $('#leave-end-date').val();
            const reason = $('#leave-reason-input').val();
            const leaveType = $('#leave-type-select').val();
            const leavePeriod = $('#leave-period-select').val();
            const contactPhone = $('#leave-contact-phone').val();
            const contactAddress = $('#leave-contact-address').val();

            if (!startDate || !endDate || !reason || !leaveType || !contactPhone || !contactAddress) return;
            
            if (new Date(startDate) > new Date(endDate)) {
                Swal.fire('ข้อผิดพลาด', 'วันที่เริ่มต้นต้องไม่มากกว่าวันที่สิ้นสุด', 'error');
                return;
            }

            showLoading("กำลังส่งคำขอลา...");
            const leaveData = { 
                teacherId: currentUser.teacherId, 
                leaveStartDate: startDate, 
                leaveEndDate: endDate, 
                reason: reason,
                leaveType: leaveType,
                leavePeriod: leavePeriod,
                contactPhone: contactPhone,
                contactAddress: contactAddress
            };
            google.script.run
                .withSuccessHandler(response => {
                    handleBackendResponse(response, (res) => {
                        appData.leaves = appData.leaves || [];
                        appData.leaves.push(...res.data);
                        Swal.fire({
                            title: 'สำเร็จ',
                            text: 'ส่งแจ้งลางานเรียบร้อยแล้ว ระบบได้แจ้งเตือนฝ่ายวิชาการแล้ว',
                            icon: 'success',
                            confirmButtonText: 'ตกลง'
                        });
                        $('#leave-reason-input').val('');
                        $('#leave-contact-address').val('');
                        renderLeaveRequestSection();
                    });
                })
                .withFailureHandler(handleBackendFailure)
                .createLeaveRequestsRange(leaveData, getSessionToken());
        });

        $('#assign-and-notify-btn').on('click', assignAndNotify);

        $('#save-settings-btn').on('click', function () {
            const logoFile = $('#setting-school-logo-file')[0].files[0];

            const processSave = (logoFileId) => {
                const settingsToSave = [
                    { key: 'schoolName', value: $('#setting-school-name').val() },
                    { key: 'departmentName', value: $('#setting-department-name').val() },
                    { key: 'academicHeadName', value: $('#setting-academic-head-name').val() },
                    { key: 'personnelHeadName', value: $('#setting-personnel-head-name').val() },
                    { key: 'deputyDirectorName', value: $('#setting-deputy-director-name').val() },
                    { key: 'directorName', value: $('#setting-director-name').val() },
                    { key: 'allowScheduleEdit', value: $('#setting-allow-schedule-edit').is(':checked').toString() }
                ];

                if (logoFileId) {
                    settingsToSave.push({ key: 'schoolLogoId', value: logoFileId });
                }

                showLoading('กำลังบันทึก...');
                google.script.run
                    .withSuccessHandler(response => {
                        handleBackendResponse(response, (res) => {
                            Swal.fire('สำเร็จ', res.message, 'success');
                            // Update local appData
                            settingsToSave.forEach(newSetting => {
                                const settingIndex = appData.settings.findIndex(s => s.key === newSetting.key);
                                if (settingIndex > -1) {
                                    appData.settings[settingIndex].value = newSetting.value;
                                } else {
                                    appData.settings.push(newSetting);
                                }
                            });
                        });
                    })
                    .withFailureHandler(handleBackendFailure)
                    .saveMultipleSettings(settingsToSave, getSessionToken());
            };

            if (logoFile) {
                showLoading('กำลังอัปโหลดโลโก้...');
                const reader = new FileReader();
                reader.onload = function (e) {
                    const base64Data = e.target.result;
                    google.script.run
                        .withSuccessHandler(res => {
                            if (res && res.status === 'success') {
    // ต้องใช้ fileId (ไม่ใช่ url) เพราะ getLogoBase64() ต้องการ Drive File ID ไปใช้เรียกไฟล์กลับมา
    processSave(res.fileId);
                            } else {
                                hideLoading();
                                Swal.fire('ข้อผิดพลาด', 'ไม่สามารถอัปโหลดโลโก้ได้: ' + (res && res.message ? res.message : ''), 'error');
                            }
                        })
                        .withFailureHandler(err => {
                            hideLoading();
                            Swal.fire('ข้อผิดพลาด', 'การเชื่อมต่อล้มเหลว', 'error');
                        })
                        .uploadLogoToDrive(base64Data, logoFile.name, getSessionToken());
                };
                reader.readAsDataURL(logoFile);
            } else {
                processSave(null);
            }
        });

        $('#notification-bell').on('click', function (e) {
            e.stopPropagation();
            $('#notification-dropdown').toggleClass('hidden');
            if (!$('#notification-dropdown').hasClass('hidden')) {
                const unreadNotifications = appData.notifications.filter(n => n.userId === currentUser.id && !n.isRead);
                unreadNotifications.forEach(n => {
                    n.isRead = true;
                    google.script.run.markNotificationAsRead(n.id, getSessionToken());
                });
                $('#notification-badge').text('0').hide();
            }
        });

        $(document).on('click', function (e) {
            if (!$('#notification-dropdown').is(e.target) && $('#notification-dropdown').has(e.target).length === 0 && !$('#notification-bell').is(e.target) && $('#notification-bell').has(e.target).length === 0) {
                $('#notification-dropdown').addClass('hidden');
            }
        });

        $('#absence-form').validate({ submitHandler: displayAssignmentSchedule });

        $('#schedule-teacher-select').on('change', function () {
            const teacherId = $(this).val();
            scheduleEditMode = false; // สลับครูใหม่ ให้กลับเป็นโหมดแสดงผล (ชื่อวิชา) เสมอ
            if (teacherId) {
                const teacher = appData.teachers.find(t => t.id === teacherId);
                if (teacher) {
                    $('#selected-teacher-name').text(teacher.name);
                    renderScheduleGrid(teacherId);
                    $('#schedule-grid-container').removeClass('hidden');
                }
            } else {
                $('#schedule-grid-container').addClass('hidden');
            }
        });

        $('#edit-schedule-grid-btn').on('click', function () {
            let teacherId = (currentRole === 'teacher') ? currentUser.teacherId : $('#schedule-teacher-select').val();
            if (!teacherId) return;
            scheduleEditMode = true;
            renderScheduleGrid(teacherId);
        });

        $('#save-schedule-grid-btn').on('click', function () {
            let teacherId = (currentRole === 'teacher') ? currentUser.teacherId : $('#schedule-teacher-select').val();
            if (!teacherId) {
                Swal.fire('ข้อผิดพลาด', 'ไม่พบรหัสครูผู้สอน', 'error');
                return;
            }
            const newSchedules = [];
            $('#schedule-grid-body tr').each(function () {
                $(this).find('.schedule-subject-select').each(function () {
                    const subjectId = $(this).val();
                    const period = $(this).data('period');
                    const day = $(this).data('day');
                    const classroomId = $(this).closest('td').find('.schedule-classroom-select').val();
                    if (subjectId && classroomId) {
                        newSchedules.push({ teacherId, day, period, subjectId, classroomId });
                    }
                });
            });
            showLoading("กำลังบันทึกตารางสอน...");
            google.script.run
                .withSuccessHandler(response => {
                    handleBackendResponse(response, (res) => {
                        // อัปเดตข้อมูลในเครื่องให้ตรงกับที่บันทึกไปแล้ว (แทนที่ตารางสอนเดิมของครูคนนี้ทั้งหมด)
                        appData.schedules = appData.schedules.filter(s => s.teacherId !== teacherId).concat(newSchedules);
                        scheduleEditMode = false; // กลับไปโหมดแสดงผล (ชื่อวิชา) ทันทีหลังบันทึกสำเร็จ
                        renderScheduleGrid(teacherId);
                        Swal.fire('สำเร็จ!', res.message, 'success');
                    });
                })
                .withFailureHandler(handleBackendFailure)
                .saveSchedules(teacherId, newSchedules, getSessionToken());
        });

    });

$(document).ready(function() {
    // ปุ่มเปิด Modal สมัครสมาชิก
    $('#open-register-btn').on('click', function() {
        $('#register-form')[0].reset();
        loadLearningAreasForRegister(); // โหลดรายชื่อกลุ่มสาระฯ มาใส่ Dropdown
        $('#register-modal').removeClass('hidden');
    });

    // ส่งข้อมูลฟอร์มสมัครสมาชิก
    $('#register-form').on('submit', function(e) {
        e.preventDefault();

        const formData = {
            username: $('#reg-username').val().trim(),
            password: $('#reg-password').val(),
            name: $('#reg-fullname').val().trim(),
            email: $('#reg-email').val().trim(),
            learningAreaId: $('#reg-learning-area').val(),
            role: 'ครูผู้สอน' // กำหนดสิทธิ์เริ่มต้นเป็น ครูผู้สอน
        };

        showLoading("กำลังสมัครสมาชิก...");

        // เรียกใช้ฟังก์ชันฝั่ง Server (Google Apps Script)
        google.script.run
            .withSuccessHandler(function(response) {
                hideLoading();
                if (response.success) {
                    Swal.fire('สำเร็จ', 'สมัครสมาชิกเรียบร้อยแล้ว สามารถเข้าสู่ระบบได้ทันที', 'success');
                    closeRegisterModal();
                } else {
                    Swal.fire('ผิดพลาด', response.message || 'ไม่สามารถสมัครสมาชิกได้', 'error');
                }
            })
            .withFailureHandler(function(err) {
                hideLoading();
                Swal.fire('ผิดพลาด', 'เกิดข้อผิดพลาดในการเชื่อมต่อเซิร์ฟเวอร์', 'error');
            })
            .registerNewUser(formData);
    });
});

// ฟังก์ชันโหลดรายชื่อกลุ่มสาระฯ มาใส่ Dropdown ในฟอร์มสมัครสมาชิก
function loadLearningAreasForRegister() {
    const $select = $('#reg-learning-area');
    $select.empty().append('<option value="">-- เลือกกลุ่มสาระฯ --</option>');
    if (appData.learningAreas && appData.learningAreas.length) {
        appData.learningAreas.forEach(la => $select.append(`<option value="${la.id}">${la.name}</option>`));
    }
}

// ฟังก์ชันเปิด Pop-up สมัครสมาชิก
function openRegisterModal() {
    if ($('#register-form').length) {
        $('#register-form')[0].reset();
    }
    loadLearningAreasForRegister();
    $('#register-modal').removeClass('hidden');
}

// ฟังก์ชันปิด Register Modal
function closeRegisterModal() {
    $('#register-modal').addClass('hidden');
}

// ฟังก์ชันปิด Item Modal (กรณีปิดแบบระบุ ID ชัดเจน)
function closeItemModal() {
    $('#item-modal').addClass('hidden');
}

// --- LINE OA HYBRID SETTINGS & TEACHER BINDINGS ---
function loadLineAdminSettings() {
    if (currentRole !== 'admin') return;
    google.script.run
        .withSuccessHandler(response => {
            handleBackendResponse(response, (res) => {
                const d = res.data || {};
                $('#line-webhook-url').val(d.webhookUrl || '');
                $('#line-enforce-hook').prop('checked', !!d.enforceWebhookSecret);
                $('#line-channel-access-token').val('');
                $('#line-token-status').html(d.hasChannelToken
                    ? '<span class="text-emerald-400"><i class="fa-solid fa-circle-check mr-1"></i>บันทึก Token ไว้ในระบบแล้ว (เว้นว่างไว้หากไม่ต้องการเปลี่ยน)</span>'
                    : '<span class="text-amber-400"><i class="fa-solid fa-triangle-exclamation mr-1"></i>ยังไม่ได้ตั้งค่า Channel Access Token</span>');
                $('#line-group-id').val(d.lineGroupId || '');
                $('#line-oa-link').val(d.lineOaLink || '');
                let webAppUrl = d.webAppUrl || '';
                if ((!webAppUrl || webAppUrl.includes('script.google.com')) && window.location.hostname.endsWith('github.io')) {
                    webAppUrl = window.location.origin + window.location.pathname.replace(/index\.html$/, '');
                }
                $('#line-web-app-url').val(webAppUrl);
                $('#line-notify-group-enabled').prop('checked', d.lineNotifyGroupEnabled !== false);
                $('#line-richmenu-status').html(d.richMenuId
                    ? `<span class="text-emerald-400">✓ ติดตั้ง Rich Menu 6 ปุ่มแล้ว (ID: ${escapeHtml(d.richMenuId)})</span>`
                    : '<span>ยังไม่ได้ติดตั้ง Rich Menu — กดปุ่มสีเหลืองด้านบนเพื่อสร้างและเปิดใช้อัตโนมัติ</span>');
                renderLineBindingsTable(d.bindings || []);
            });
        })
        .withFailureHandler(handleBackendFailure)
        .getLineAdminConfig(getSessionToken());
}

function renderLineBindingsTable(bindings) {
    $('#line-bindings-count').text(bindings.length);
    const $tbody = $('#line-bindings-tbody').empty();
    if (bindings.length === 0) {
        $tbody.append('<tr><td colspan="4" class="py-6 text-center text-navy-muted">ยังไม่มีครูผูกบัญชี LINE OA ส่วนตัว</td></tr>');
        return;
    }
    bindings.forEach(b => {
        const linkedStr = b.linkedAt
            ? new Date(b.linkedAt).toLocaleString('th-TH', { dateStyle: 'medium', timeStyle: 'short' })
            : '-';
        $tbody.append(`
            <tr class="hover:bg-navy-main/50">
                <td class="py-3 px-4">
                    <div class="font-semibold text-navy-light">${escapeHtml(b.lineDisplayName || '-')}</div>
                    <div class="text-xs text-navy-muted font-mono">${escapeHtml(b.lineUserId || '')}</div>
                </td>
                <td class="py-3 px-4 font-medium">${escapeHtml(b.teacherName || '-')}</td>
                <td class="py-3 px-4 text-navy-muted text-xs">${escapeHtml(linkedStr)}</td>
                <td class="py-3 px-4 text-center">
                    <button type="button" class="btn-unbind-line px-3 py-1.5 rounded-md bg-red-500/15 text-red-400 hover:bg-red-500 hover:text-white text-xs font-semibold transition-colors" data-id="${escapeHtml(b.id)}" data-name="${escapeHtml(b.teacherName || b.lineDisplayName)}">
                        ยกเลิกผูก
                    </button>
                </td>
            </tr>
        `);
    });
}

$(document).ready(function () {
    $('#btn-copy-webhook-url').on('click', function () {
        const url = $('#line-webhook-url').val();
        if (!url) return;
        navigator.clipboard.writeText(url).then(() => {
            Swal.fire({ icon: 'success', title: 'คัดลอก Webhook URL แล้ว', timer: 1200, showConfirmButton: false });
        });
    });

    $('#btn-save-line-settings').on('click', function () {
        const payload = {
            enforceWebhookSecret: $('#line-enforce-hook').is(':checked'),
            channelAccessToken: $('#line-channel-access-token').val().trim(),
            lineGroupId: $('#line-group-id').val().trim(),
            lineOaLink: $('#line-oa-link').val().trim(),
            webAppUrl: $('#line-web-app-url').val().trim(),
            lineNotifyGroupEnabled: $('#line-notify-group-enabled').is(':checked')
        };
        showLoading('กำลังบันทึกการตั้งค่า LINE...');
        google.script.run
            .withSuccessHandler(response => {
                handleBackendResponse(response, (res) => {
                    Swal.fire('สำเร็จ', res.message || 'บันทึกการตั้งค่า LINE เรียบร้อยแล้ว', 'success');
                    loadLineAdminSettings();
                });
            })
            .withFailureHandler(handleBackendFailure)
            .saveLineAdminConfig(payload, getSessionToken());
    });

    $('#btn-test-line-group').on('click', function () {
        showLoading('กำลังส่งข้อความทดสอบ...');
        google.script.run
            .withSuccessHandler(response => {
                handleBackendResponse(response, (res) => {
                    Swal.fire('สำเร็จ', res.message, 'success');
                });
            })
            .withFailureHandler(handleBackendFailure)
            .testSendLineGroup(getSessionToken());
    });

    $('#btn-create-rich-menu').on('click', function () {
        showLoading('กำลังสร้างและอัปโหลด Rich Menu (6 ปุ่ม)...');
        const base64Png = generateRichMenuPngBase64();
        const webAppUrl = $('#line-web-app-url').val().trim();
        google.script.run
            .withSuccessHandler(response => {
                handleBackendResponse(response, (res) => {
                    Swal.fire('สำเร็จ!', res.message || 'เปิดใช้งาน Rich Menu 6 ปุ่มแล้ว', 'success');
                    loadLineAdminSettings();
                });
            })
            .withFailureHandler(handleBackendFailure)
            .createAndActivateRichMenu(base64Png, getSessionToken(), webAppUrl);
    });

    $('#btn-download-rich-menu').on('click', function () {
        const dataUrl = generateRichMenuPngBase64();
        const a = document.createElement('a');
        a.href = dataUrl;
        a.download = 'richmenu-2500x1686.png';
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
    });

    $('#btn-refresh-line-bindings').on('click', loadLineAdminSettings);

    $('#btn-sync-teachers-sheet').on('click', function () {
        Swal.fire({
            title: 'ซิงค์และล้างรายชื่อครูค้าง/ซ้ำ?',
            text: 'ระบบจะปรับชีต Teachers ใน Google Sheet ให้ตรงกับบัญชีในหน้าจัดการผู้ใช้ เรียงลำดับใหม่ และโอนย้ายตารางสอน/การลาที่ซ้ำซ้อนโดยไม่ทำข้อมูลหาย',
            icon: 'question',
            showCancelButton: true,
            confirmButtonText: 'ดำเนินการเลย',
            cancelButtonText: 'ยกเลิก',
            confirmButtonColor: '#0f4c5c'
        }).then((result) => {
            if (!result.isConfirmed) return;
            showLoading('กำลังซิงค์และทำความสะอาดชีต Teachers...');
            google.script.run
                .withSuccessHandler(response => {
                    handleBackendResponse(response, (res) => {
                        if (res.appData) {
                            applyLoadedAppData(res.appData);
                        }
                        Swal.fire('ซิงค์ข้อมูลสำเร็จ', res.message || 'ปรับปรุงฐานข้อมูลครูเรียบร้อยแล้ว', 'success');
                    });
                })
                .withFailureHandler(handleBackendFailure)
                .syncTeachersSheet(getSessionToken());
        });
    });

    $(document).on('click', '.btn-unbind-line', function () {
        const bindingId = $(this).data('id');
        const name = $(this).data('name');
        Swal.fire({
            title: 'ยืนยันยกเลิกการผูกบัญชี?',
            text: `ครู "${name}" จะต้องพิมพ์ผูกบัญชีใหม่อีกครั้งหากต้องการใช้งานผ่าน LINE`,
            icon: 'warning',
            showCancelButton: true,
            confirmButtonText: 'ใช่, ยกเลิกผูก',
            cancelButtonText: 'ยกเลิก'
        }).then((result) => {
            if (result.isConfirmed) {
                showLoading('กำลังยกเลิกการผูกบัญชี...');
                google.script.run
                    .withSuccessHandler(response => {
                        handleBackendResponse(response, () => {
                            Swal.fire('สำเร็จ', 'ยกเลิกการผูกบัญชีเรียบร้อยแล้ว', 'success');
                            loadLineAdminSettings();
                        });
                    })
                    .withFailureHandler(handleBackendFailure)
                    .unbindLineTeacher(bindingId, getSessionToken());
            }
        });
    });
});

function generateRichMenuPngBase64() {
    const W = 2500, H = 1686;
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');

    ctx.fillStyle = '#eef2f6';
    ctx.fillRect(0, 0, W, H);

    const cards = [
        { icon: '📅', title: 'ตารางสอนวันนี้', sub: 'ดูคาบสอน & ห้องเรียนวันนี้', pill: 'แตะใช้งาน', accent: '#0d9488', circleBg: '#ccfbf1', pillBg: '#ccfbf1', pillText: '#0f766e', dark: false },
        { icon: '✉️', title: 'แจ้งลางาน', sub: 'ลาป่วย • ลากิจ • ส่งตรงวิชาการ', pill: 'แตะใช้งาน', accent: '#ea580c', circleBg: '#ffedd5', pillBg: '#ffedd5', pillText: '#c2410c', dark: false },
        { icon: '🔄', title: 'สอนแทนของฉัน', sub: 'เช็คคาบสอนแทนที่ได้รับมอบหมาย', pill: 'แตะใช้งาน', accent: '#4f46e5', circleBg: '#e0e7ff', pillBg: '#e0e7ff', pillText: '#4338ca', dark: false },
        { icon: '🗓️', title: 'ตารางสอนทั้งสัปดาห์', sub: 'ดูตารางสอน จันทร์–ศุกร์ ครบทุกคาบ', pill: 'แตะใช้งาน', accent: '#0284c7', circleBg: '#e0f2fe', pillBg: '#e0f2fe', pillText: '#0369a1', dark: false },
        { icon: '📝', title: 'ประวัติ & สถานะการลา', sub: 'ตรวจสอบสถานะการอนุมัติใบลา', pill: 'แตะใช้งาน', accent: '#7c3aed', circleBg: '#ede9fe', pillBg: '#ede9fe', pillText: '#6d28d9', dark: false },
        { icon: '🎓', title: 'เปิดเว็บระบบจัดสอนแทน', sub: 'เข้าสู่ระบบฉบับเต็ม (Web App)', pill: 'เปิดเว็บเลย →', accent: '#facc15', circleBg: 'rgba(255,255,255,0.14)', pillBg: '#facc15', pillText: '#0f172a', dark: true }
    ];

    const padX = 36, padY = 36, gap = 30;
    const cardW = (W - padX * 2 - gap * 2) / 3;
    const cardH = (H - padY * 2 - gap) / 2;

    const roundRectPath = (x, y, w, h, r) => {
        ctx.beginPath();
        ctx.moveTo(x + r, y);
        ctx.arcTo(x + w, y, x + w, y + h, r);
        ctx.arcTo(x + w, y + h, x, y + h, r);
        ctx.arcTo(x, y + h, x, y, r);
        ctx.arcTo(x, y, x + w, y, r);
        ctx.closePath();
    };

    cards.forEach((c, idx) => {
        const col = idx % 3;
        const row = Math.floor(idx / 3);
        const x = padX + col * (cardW + gap);
        const y = padY + row * (cardH + gap);

        ctx.save();
        ctx.shadowColor = 'rgba(15, 23, 42, 0.08)';
        ctx.shadowBlur = 24;
        ctx.shadowOffsetY = 8;
        roundRectPath(x, y, cardW, cardH, 32);
        if (c.dark) {
            const grad = ctx.createLinearGradient(x, y, x + cardW, y + cardH);
            grad.addColorStop(0, '#0f4c5c');
            grad.addColorStop(1, '#0b667a');
            ctx.fillStyle = grad;
        } else {
            ctx.fillStyle = '#ffffff';
        }
        ctx.fill();
        ctx.restore();

        if (!c.dark) {
            ctx.save();
            roundRectPath(x, y, cardW, cardH, 32);
            ctx.clip();
            ctx.fillStyle = c.accent;
            ctx.fillRect(x, y, cardW, 14);
            ctx.restore();
        }

        const cx = x + cardW / 2;
        const cy = y + 215;
        ctx.beginPath();
        ctx.arc(cx, cy, 96, 0, Math.PI * 2);
        ctx.fillStyle = c.circleBg;
        ctx.fill();

        ctx.font = '96px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(c.icon, cx, cy + 4);

        ctx.fillStyle = c.dark ? '#ffffff' : '#0f172a';
        ctx.font = 'bold 54px Sarabun, sans-serif';
        ctx.fillText(c.title, cx, y + 405);

        ctx.fillStyle = c.dark ? '#cbd5e1' : '#64748b';
        ctx.font = '34px Sarabun, sans-serif';
        ctx.fillText(c.sub, cx, y + 475);

        const pillW = 280, pillH = 74;
        const px = cx - pillW / 2, py = y + cardH - 138;
        roundRectPath(px, py, pillW, pillH, 37);
        ctx.fillStyle = c.pillBg;
        ctx.fill();

        ctx.fillStyle = c.pillText;
        ctx.font = 'bold 34px Sarabun, sans-serif';
        ctx.fillText(c.pill, cx, py + pillH / 2 + 2);
    });

    return canvas.toDataURL('image/png');
}
