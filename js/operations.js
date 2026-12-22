function getUniqueTeachersPreferringScheduled() {
        // คงลำดับตาม appData.teachers (ซึ่งเรียงตรงตามลำดับในหน้าจัดการผู้ใช้แล้ว) และตัดชื่อซ้ำออก
        const seenNames = new Set();
        const result = [];
        (appData.teachers || []).forEach(t => {
            const normName = String(t.name || '').trim().toLowerCase();
            if (!normName || seenNames.has(normName)) return;
            seenNames.add(normName);
            result.push(t);
        });
        return result;
    }

function populateScheduleTeacherSelect() {
        scheduleEditMode = false;
        const $select = $('#schedule-teacher-select');
        const $selectorDiv = $('#schedule-teacher-selector-div');
        const $displayDiv = $('#schedule-teacher-display');

        if ($select.hasClass("select2-hidden-accessible")) {
            $select.select2('destroy');
        }
        $select.empty();

        const uniqueTeachers = getUniqueTeachersPreferringScheduled();

        if (currentRole === 'teacher') {
            $selectorDiv.hide();
            $displayDiv.show();
            const teacher = uniqueTeachers.find(t => t.id === currentUser.teacherId)
                || appData.teachers.find(t => t.id === currentUser.teacherId);
            if (teacher) {
                $('#schedule-teacher-name-static').text(teacher.name);
                $('#selected-teacher-name').text(teacher.name);
                renderScheduleGrid(teacher.id);
                $('#schedule-grid-container').removeClass('hidden');
            }
        } else {
            $selectorDiv.show();
            $displayDiv.hide();
            $select.append('<option value="">-- เลือกครูเพื่อแสดงตารางสอน --</option>');
            uniqueTeachers.forEach(t => $select.append(`<option value="${escapeHtml(t.id)}">${escapeHtml(t.name)}</option>`));
            $select.prop('disabled', false).select2({ width: '100%' });
            $('#schedule-grid-container').addClass('hidden');
        }
    }

    function renderScheduleGrid(teacherId) {
        const $gridHead = $('#schedule-grid-header').empty();
        const $gridBody = $('#schedule-grid-body').empty();
        const days = [
            { key: 'MON', label: 'จันทร์' },
            { key: 'TUE', label: 'อังคาร' },
            { key: 'WED', label: 'พุธ' },
            { key: 'THU', label: 'พฤหัสบดี' },
            { key: 'FRI', label: 'ศุกร์' }
        ];
        // คาบเรียน 7 คาบ + คอลัมน์พักรับประทานอาหารกลางวันคั่นหลังคาบที่ 3
        const periodCols = [
            { period: 1, label: 'คาบที่ 1', time: '8.30-9.30' },
            { period: 2, label: 'คาบที่ 2', time: '9.30-10.30' },
            { period: 3, label: 'คาบที่ 3', time: '10.30-11.30' },
            { isBreak: true, label: 'พักกลางวัน', time: '11.30-12.30' },
            { period: 4, label: 'คาบที่ 4', time: '12.30-13.30' },
            { period: 5, label: 'คาบที่ 5', time: '13.30-14.30' },
            { period: 6, label: 'คาบที่ 6', time: '14.30-15.30' },
            { period: 7, label: 'คาบที่ 7', time: '15.30-16.30' }
        ];

        const allowEdit = appData.settings?.find(s => s.key === 'allowScheduleEdit')?.value !== 'false';
        let canEdit = ['admin', 'academic_head'].includes(currentRole) || (allowEdit && currentRole === 'teacher' && teacherId === currentUser.teacherId);

        // ถ้าไม่มีสิทธิ์แก้ไขเลย ให้บังคับปิดโหมดแก้ไขเสมอ
        if (!canEdit) scheduleEditMode = false;
        const isEditing = canEdit && scheduleEditMode;

        // กรองรายวิชาและห้องเรียนใน Dropdown ตาม "ระดับชั้นที่สอน" ของครูท่านนั้น เพื่อไม่ให้ตัวเลือกยาวเกินไป
        const teacherObj = (appData.teachers || []).find(t => t.id === teacherId) || {};
        const userObj = (appData.users || []).find(u => u.teacherId === teacherId) || {};
        const rawGrades = String(teacherObj.gradeLevels || userObj.gradeLevels || '').trim();
        const teacherGrades = rawGrades ? rawGrades.split(',').map(g => g.trim()).filter(Boolean) : [];
        const hasGradeFilter = teacherGrades.length > 0;

        const getFilteredSubjectsForEntry = (currentSubjectId) => {
            if (!hasGradeFilter) return appData.subjects || [];
            return (appData.subjects || []).filter(s => {
                if (s.id === currentSubjectId) return true;
                const lv = String(s.level || '').trim();
                if (!lv || lv === 'ทั้งหมด' || lv === 'รวม' || lv === 'กิจกรรม' || lv === 'ทุกระดับชั้น') return true;
                return teacherGrades.some(g => lv === g || lv.includes(g));
            });
        };

        const getFilteredClassroomsForEntry = (currentClassroomId) => {
            if (!hasGradeFilter) return appData.classrooms || [];
            return (appData.classrooms || []).filter(c => {
                if (c.id === currentClassroomId) return true;
                const cname = String(c.name || '').trim();
                const ccode = String(c.code || '').trim();
                return teacherGrades.some(g => cname.includes(g) || ccode.includes(g));
            });
        };

        $('#schedule-grade-filter-hint').remove();
        if (isEditing) {
            const hintText = hasGradeFilter
                ? `<i class="fa-solid fa-filter mr-1.5 text-sky-400"></i>กรองตัวเลือกวิชาและห้องเรียนตามระดับชั้นที่สอน: <strong>${escapeHtml(teacherGrades.join(', '))}</strong>`
                : `<i class="fa-solid fa-circle-info mr-1.5 text-amber-400"></i>ยังไม่ได้ระบุ "ระดับชั้นที่สอน" จึงแสดงรายวิชาทั้งหมด (ระบุได้ที่แก้ไขข้อมูลส่วนตัว/จัดการผู้ใช้ เพื่อให้ตัวเลือกกระชับขึ้น)`;
            $('#schedule-grid-container h3').after(`<p id="schedule-grade-filter-hint" class="text-xs text-navy-muted mb-3 px-3 py-2 rounded-xl bg-slate-500/10 border border-slate-500/20">${hintText}</p>`);
        }

        $('#edit-schedule-grid-btn').toggle(canEdit && !isEditing);
        $('#save-schedule-grid-btn').toggle(isEditing);

        // Header (คาบ เป็นคอลัมน์ พร้อมเวลา)
        $gridHead.append('<th class="py-3 px-2 text-center w-24 border-b border-navy-light">วัน</th>');
        periodCols.forEach(col => {
            if (col.isBreak) {
                $gridHead.append(`<th class="py-3 px-2 text-center w-20 border-b border-navy-light text-amber-600 dark:text-amber-400">${col.label}<br><span class="text-xs font-normal">${col.time}</span></th>`);
            } else {
                $gridHead.append(`<th class="py-3 px-2 text-center w-24 border-b border-navy-light">${col.label}<br><span class="text-xs font-normal text-navy-muted">${col.time}</span></th>`);
            }
        });

        // Body (วัน เป็นแถว)
        days.forEach(day => {
            let row = `<tr><td class="py-3 px-2 text-center font-semibold text-navy-muted border-b border-r border-navy-light/50 align-middle">${day.label}</td>`;
            periodCols.forEach(col => {
                if (col.isBreak) {
                    row += `<td class="p-1 border-b border-r border-navy-light/50 align-middle h-full min-w-[60px] bg-amber-50 dark:bg-amber-500/10 text-center text-xs text-amber-600 dark:text-amber-400">พัก</td>`;
                    return;
                }
                const period = col.period;
                const entry = appData.schedules.find(s => s.teacherId === teacherId && s.day === day.key && s.period == period);

                const isFilled = entry?.subjectId;
                const bgClass = isFilled ? 'bg-blue-100 dark:bg-blue-500/20 border-blue-200 dark:border-blue-500/30' : 'bg-transparent border-gray-100 dark:border-navy-light/30';
                const textClass1 = isFilled ? 'text-blue-700 dark:text-blue-300 font-bold' : 'text-navy-muted/50';
                const textClass2 = isFilled ? 'text-blue-600 dark:text-blue-400' : 'text-navy-muted/50';

                let cellInner;
                if (isEditing) {
                    // โหมดแก้ไข: กรองวิชาและห้องเรียนตามระดับชั้นที่ครูสอน + แสดง "ชื่อวิชา ระดับชั้น" แทนรหัสวิชาเพื่อให้อ่านง่ายไม่สับสน
                    const filteredSubjects = getFilteredSubjectsForEntry(entry?.subjectId);
                    const filteredClassrooms = getFilteredClassroomsForEntry(entry?.classroomId);
                    let subjectOptions = '<option value="">-</option>' + filteredSubjects.map(s => {
                        const label = s.level ? `${s.name} ${s.level}` : s.name;
                        return `<option value="${s.id}" ${entry?.subjectId === s.id ? 'selected' : ''}>${escapeHtml(label)}</option>`;
                    }).join('');
                    let classroomOptions = '<option value="">-</option>' + filteredClassrooms.map(c => `<option value="${c.id}" ${entry?.classroomId === c.id ? 'selected' : ''}>${escapeHtml(c.name)}</option>`).join('');
                    cellInner = `
                        <select class="schedule-subject-select w-full text-xs text-center bg-transparent border-none outline-none appearance-none cursor-pointer ${textClass1}" data-day="${day.key}" data-period="${period}">${subjectOptions}</select>
                        <select class="schedule-classroom-select w-full text-[10px] text-center bg-transparent border-none outline-none appearance-none cursor-pointer ${textClass2}" data-day="${day.key}" data-period="${period}">${classroomOptions}</select>`;
                } else {
                    // โหมดแสดงผล (ไม่แก้ไข): แสดง "ชื่อวิชา" แบบข้อความล้วน แทนรหัสวิชา
                    const subject = isFilled ? appData.subjects.find(s => s.id === entry.subjectId) : null;
                    const classroom = entry?.classroomId ? appData.classrooms.find(c => c.id === entry.classroomId) : null;
                    cellInner = `
                        <span class="w-full text-xs text-center block ${textClass1}">${subject ? escapeHtml(subject.name) : '-'}</span>
                        <span class="w-full text-[10px] text-center block ${textClass2}">${classroom ? escapeHtml(classroom.name) : ''}</span>`;
                }

                row += `<td class="p-1 border-b border-r border-navy-light/50 align-middle h-full min-w-[80px]">
                    <div class="rounded-lg border p-1 ${bgClass} h-full min-h-[60px] flex flex-col justify-center items-center gap-1 transition-all ${isEditing ? 'hover:bg-blue-50 dark:hover:bg-blue-500/30' : ''}">
                        ${cellInner}
                    </div>
                </td>`;
            });
            $gridBody.append(row + '</tr>');
        });

        // Mobile Day-Tabs View (แสดงผลอ่านง่ายบนมือถือ ไม่ต้องเลื่อนซ้าย-ขวา)
        const $mobileView = $('#schedule-mobile-view').empty();
        const todayIdx = new Date().getDay();
        const defaultDayKey = ['MON', 'TUE', 'WED', 'THU', 'FRI'][Math.max(0, Math.min(4, todayIdx - 1))] || 'MON';
        const tabsHtml = days.map(d => `
            <button type="button" class="mobile-day-tab flex-1 py-2 px-1 text-xs font-semibold rounded-lg border border-navy-light transition-colors ${d.key === defaultDayKey ? 'active' : 'bg-navy-main text-navy-muted'}" data-day="${d.key}">
                ${d.label}
            </button>
        `).join('');
        const cardsHtml = days.map(day => {
            const items = periodCols.map(col => {
                if (col.isBreak) {
                    return `<div class="flex items-center justify-between px-3 py-2 rounded-lg bg-amber-50 dark:bg-amber-500/10 border border-amber-500/20 text-xs text-amber-600 dark:text-amber-400">
                        <span class="font-semibold">${col.label}</span>
                        <span>${col.time}</span>
                    </div>`;
                }
                const period = col.period;
                const entry = appData.schedules.find(s => s.teacherId === teacherId && s.day === day.key && s.period == period);
                const isFilled = entry?.subjectId;
                const subject = isFilled ? appData.subjects.find(s => s.id === entry.subjectId) : null;
                const classroom = entry?.classroomId ? appData.classrooms.find(c => c.id === entry.classroomId) : null;
                if (isEditing) {
                    const filteredSubjects = getFilteredSubjectsForEntry(entry?.subjectId);
                    const filteredClassrooms = getFilteredClassroomsForEntry(entry?.classroomId);
                    let subjectOptions = '<option value="">-- ว่าง --</option>' + filteredSubjects.map(s => {
                        const label = s.level ? `${s.name} ${s.level}` : s.name;
                        return `<option value="${s.id}" ${entry?.subjectId === s.id ? 'selected' : ''}>${escapeHtml(label)}</option>`;
                    }).join('');
                    let classroomOptions = '<option value="">-- ห้อง --</option>' + filteredClassrooms.map(c => `<option value="${c.id}" ${entry?.classroomId === c.id ? 'selected' : ''}>${escapeHtml(c.name)}</option>`).join('');
                    return `<div class="p-3 rounded-lg border border-navy-light bg-navy-main flex flex-col gap-2">
                        <div class="flex justify-between text-xs text-navy-muted font-semibold">
                            <span>${col.label}</span><span>${col.time}</span>
                        </div>
                        <select class="mobile-schedule-subject-select w-full text-xs py-1.5 px-2 rounded" data-day="${day.key}" data-period="${period}">${subjectOptions}</select>
                        <select class="mobile-schedule-classroom-select w-full text-xs py-1.5 px-2 rounded" data-day="${day.key}" data-period="${period}">${classroomOptions}</select>
                    </div>`;
                }
                return `<div class="p-3 rounded-lg border ${isFilled ? 'bg-blue-100 dark:bg-blue-500/20 border-blue-200 dark:border-blue-500/30' : 'bg-navy-main/50 border-navy-light/50'} flex items-center justify-between gap-2">
                    <div>
                        <div class="text-xs text-navy-muted">${col.label} (${col.time})</div>
                        <div class="text-sm font-semibold ${isFilled ? 'text-blue-700 dark:text-blue-300' : 'text-navy-muted/60'}">${subject ? escapeHtml(subject.name) : 'คาบว่าง'}</div>
                    </div>
                    ${classroom ? `<span class="text-xs px-2 py-1 rounded bg-navy-card border border-navy-light text-navy-light">${escapeHtml(classroom.name)}</span>` : ''}
                </div>`;
            }).join('');
            return `<div class="mobile-day-panel space-y-2 ${day.key === defaultDayKey ? '' : 'hidden'}" data-day="${day.key}">${items}</div>`;
        }).join('');

        $mobileView.html(`<div class="flex gap-1.5 mb-3">${tabsHtml}</div>${cardsHtml}`);
        $mobileView.find('.mobile-day-tab').on('click', function () {
            const targetDay = $(this).data('day');
            $mobileView.find('.mobile-day-tab').removeClass('active bg-navy-main text-navy-muted').addClass('bg-navy-main text-navy-muted');
            $(this).addClass('active').removeClass('bg-navy-main text-navy-muted');
            $mobileView.find('.mobile-day-panel').addClass('hidden');
            $mobileView.find(`.mobile-day-panel[data-day="${targetDay}"]`).removeClass('hidden');
        });
        $mobileView.find('.mobile-schedule-subject-select').on('change', function () {
            const d = $(this).data('day'), p = $(this).data('period');
            $gridBody.find(`.schedule-subject-select[data-day="${d}"][data-period="${p}"]`).val($(this).val());
        });
        $mobileView.find('.mobile-schedule-classroom-select').on('change', function () {
            const d = $(this).data('day'), p = $(this).data('period');
            $gridBody.find(`.schedule-classroom-select[data-day="${d}"][data-period="${p}"]`).val($(this).val());
        });
    }

    // --- SWAP CLASSES FUNCTIONS ---

    function syncSwapCurrentUserTeacherId() {
        const freshUser = (appData.users || []).find(u => u.id === currentUser.id);
        if (freshUser && freshUser.teacherId && freshUser.teacherId !== currentUser.teacherId) {
            currentUser.teacherId = freshUser.teacherId;
            sessionStorage.setItem('loggedInUser', JSON.stringify(currentUser));
        }

        const hasOwnSchedules = (appData.schedules || []).some(s => String(s.teacherId).trim() === String(currentUser.teacherId || '').trim());
        if (!hasOwnSchedules) {
            const myName = String(currentUser.displayName || '').trim().toLowerCase();
            const myUser = String(currentUser.username || '').trim().toLowerCase();
            const matchedTeacher = (appData.teachers || []).find(t => {
                const tName = String(t.name || '').trim().toLowerCase();
                const tCode = String(t.code || '').trim().toLowerCase();
                const nameMatch = (myName && tName === myName) || (myUser && tCode === myUser);
                return nameMatch && (appData.schedules || []).some(s => String(s.teacherId).trim() === String(t.id).trim());
            });
            if (matchedTeacher) {
                currentUser.teacherId = matchedTeacher.id;
                sessionStorage.setItem('loggedInUser', JSON.stringify(currentUser));
            }
        }
    }

    function initializeSwapClasses() {
        $('#swap-partners-section').addClass('hidden');
        syncSwapCurrentUserTeacherId();

        // แสดงตารางสอนและคำขอแลกคาบจากหน่วยความจำทันที (0ms ไม่ต้องขึ้นหน้าโหลดเต็มจอให้รอนาน)
        if (currentUser.teacherId) {
            $('#swap-teacher-name').text(currentUser.displayName || currentUser.username);
            renderSwapScheduleGrid();
            renderPendingSwapRequests();
        }

        // ซิงค์ข้อมูลล่าสุดเบื้องหลังเงียบๆ เฉพาะเมื่อข้อมูลเก่าเกิน 30 วินาที หรือยังไม่พบ teacherId
        const isStale = (Date.now() - (window._lastSwapSyncAt || 0)) > 30000;
        if (!isStale && currentUser.teacherId) {
            return;
        }

        if (!currentUser.teacherId) {
            showLoading('กำลังตรวจสอบข้อมูลตารางสอน...');
        }

        google.script.run
            .withSuccessHandler(response => {
                hideLoading();
                if (typeof response === 'string') {
                    try { response = JSON.parse(response); } catch (e) { return; }
                }
                if (response && response.status === 'success' && response.data) {
                    appData.teachers = response.data.teachers;
                    appData.schedules = response.data.schedules;
                    appData.subjects = response.data.subjects;
                    appData.classrooms = response.data.classrooms;
                    appData.swapRequests = response.data.swapRequests;
                    appData.users = response.data.users;
                    window._lastSwapSyncAt = Date.now();

                    syncSwapCurrentUserTeacherId();

                    if (!currentUser.teacherId) {
                        Swal.fire('ข้อผิดพลาด', 'บัญชีของคุณไม่ได้ผูกกับข้อมูลครู ไม่สามารถหาคู่แลกคาบได้ กรุณาให้ผู้ดูแลระบบผูกข้อมูลครูให้บัญชีนี้ก่อน (เข้าไปที่จัดการผู้ใช้ แล้วกดบันทึกซ้ำ)', 'error');
                        showSection('dashboard', document.querySelector('.nav-link'));
                        return;
                    }

                    // อัปเดตตารางเงียบๆ เฉพาะถ้าผู้ใช้ยังเปิดหน้าหาคู่แลกคาบอยู่
                    if ($('#swap-classes').is(':visible')) {
                        $('#swap-teacher-name').text(currentUser.displayName || currentUser.username);
                        renderSwapScheduleGrid();
                        renderPendingSwapRequests();
                    }
                }
            })
            .withFailureHandler(() => {
                hideLoading();
                if (!currentUser.teacherId) {
                    Swal.fire('ข้อผิดพลาด', 'ไม่พบข้อมูลครูสำหรับบัญชีนี้ กรุณาติดต่อผู้ดูแลระบบ', 'error');
                }
            })
            .getAllData(getSessionToken());
    }

    function renderSwapScheduleGrid() {
        const teacherId = currentUser.teacherId;
        const $gridHead = $('#swap-schedule-grid-header').empty();
        const $gridBody = $('#swap-schedule-grid-body').empty();
        const days = [
            { key: 'MON', label: 'จันทร์' },
            { key: 'TUE', label: 'อังคาร' },
            { key: 'WED', label: 'พุธ' },
            { key: 'THU', label: 'พฤหัสบดี' },
            { key: 'FRI', label: 'ศุกร์' }
        ];
        // ใช้โครงสร้างคาบเดียวกับหน้า "ตารางสอน" หลัก (7 คาบ + คั่นพักกลางวัน) เพื่อความสอดคล้องกันทั้งระบบ
        const periodCols = [
            { period: 1, label: 'คาบ 1', time: '8.30-9.30' },
            { period: 2, label: 'คาบ 2', time: '9.30-10.30' },
            { period: 3, label: 'คาบ 3', time: '10.30-11.30' },
            { isBreak: true, label: 'พักกลางวัน', time: '11.30-12.30' },
            { period: 4, label: 'คาบ 4', time: '12.30-13.30' },
            { period: 5, label: 'คาบ 5', time: '13.30-14.30' },
            { period: 6, label: 'คาบ 6', time: '14.30-15.30' },
            { period: 7, label: 'คาบ 7', time: '15.30-16.30' }
        ];

        $gridHead.append('<th class="py-3 px-2 text-center w-24 border-b border-navy-light">วัน</th>');
        periodCols.forEach(col => {
            if (col.isBreak) {
                $gridHead.append(`<th class="py-3 px-2 text-center w-20 border-b border-navy-light text-amber-600 dark:text-amber-400">${col.label}<br><span class="text-xs font-normal">${col.time}</span></th>`);
            } else {
                $gridHead.append(`<th class="py-3 px-2 text-center w-24 border-b border-navy-light">${col.label}<br><span class="text-xs font-normal text-navy-muted">${col.time}</span></th>`);
            }
        });

        days.forEach(day => {
            let row = `<tr><td class="py-3 px-2 text-center font-semibold text-navy-muted border-b border-r border-navy-light/50 align-middle">${day.label}</td>`;
            periodCols.forEach(col => {
                if (col.isBreak) {
                    row += `<td class="p-1 border-b border-r border-navy-light/50 align-middle h-full min-w-[60px] bg-amber-50 dark:bg-amber-500/10 text-center text-xs text-amber-600 dark:text-amber-400">พัก</td>`;
                    return;
                }
                const period = col.period;
                const entry = (appData.schedules || []).find(s => String(s.teacherId).trim() === String(teacherId || '').trim() && s.day === day.key && s.period == period);

                const isFilled = entry?.subjectId;
                const bgClass = isFilled ? 'bg-indigo-100 dark:bg-indigo-500/20 border-indigo-200 dark:border-indigo-500/30 cursor-pointer hover:bg-indigo-200 dark:hover:bg-indigo-500/40' : 'bg-transparent border-gray-100 dark:border-navy-light/30 cursor-default text-navy-muted/30';

                if (isFilled) {
                    const subject = appData.subjects.find(s => s.id === entry.subjectId);
                    const classroom = appData.classrooms.find(c => c.id === entry.classroomId);
                    const cellContent = `<div class="font-bold text-indigo-700 dark:text-indigo-300 text-xs">${escapeHtml(subject?.name || subject?.code || '')}</div><div class="text-[10px] text-indigo-600 dark:text-indigo-400">${escapeHtml(classroom?.name || '')}</div>`;

                    row += `<td class="p-1 border-b border-r border-navy-light/50 align-middle h-full min-w-[80px]">
                        <div class="rounded-lg border p-1 ${bgClass} h-full min-h-[60px] flex flex-col justify-center items-center gap-1 transition-all" onclick="findSwapPartners('${entry.day}', ${period}, '${entry.subjectId}', '${entry.classroomId}')">
                            ${cellContent}
                        </div>
                    </td>`;
                } else {
                    row += `<td class="p-1 border-b border-r border-navy-light/50 align-middle h-full min-w-[80px]">
                        <div class="rounded-lg border p-1 ${bgClass} h-full min-h-[60px] flex flex-col justify-center items-center">-</div>
                    </td>`;
                }
            });
            $gridBody.append(row + '</tr>');
        });
    }

    function findSwapPartners(reqDay, reqPeriod, reqSubjectId, reqClassroomId) {
        const reqSubject = appData.subjects.find(s => s.id === reqSubjectId);
        const reqClassroom = appData.classrooms.find(c => c.id === reqClassroomId);
        
        $('#swap-target-subject-name').text(`${reqSubject?.code} (${reqClassroom?.name}) - วัน${getDayName(reqDay)} คาบ ${reqPeriod}`);
        $('#swap-partners-section').removeClass('hidden');

        const myTeacherId = currentUser.teacherId;
        const partners = [];

        // 1. Find teachers who are FREE on reqDay/reqPeriod
        const otherTeachers = appData.teachers.filter(t => t.id !== myTeacherId);
        
        otherTeachers.forEach(otherTeacher => {
            const isFreeWhenIneed = !appData.schedules.some(s => s.teacherId === otherTeacher.id && s.day === reqDay && s.period == reqPeriod);
            
            if (isFreeWhenIneed) {
                // 2. Find their classes that they teach in the SAME classroom
                const theirClassesSameRoom = appData.schedules.filter(s => s.teacherId === otherTeacher.id && s.classroomId === reqClassroomId);
                
                // 3. For each of their classes, check if I am FREE
                const swapOptions = [];
                theirClassesSameRoom.forEach(theirClass => {
                    const amIFree = !appData.schedules.some(myS => myS.teacherId === myTeacherId && myS.day === theirClass.day && myS.period == theirClass.period);
                    if (amIFree) {
                        const theirSubject = appData.subjects.find(s => s.id === theirClass.subjectId);
                        swapOptions.push({
                            day: theirClass.day,
                            period: theirClass.period,
                            subjectId: theirSubject?.id || '',
                            subjectCode: theirSubject?.code || 'ไม่ระบุ'
                        });
                    }
                });

                if (swapOptions.length > 0) {
                    partners.push({
                        teacher: otherTeacher,
                        swapOptions: swapOptions
                    });
                }
            }
        });

        renderSwapPartners(partners, reqDay, reqPeriod, reqSubjectId, reqClassroomId);
    }

    function renderSwapPartners(partners, reqDay, reqPeriod, reqSubjectId, reqClassroomId) {
        const $container = $('#swap-partners-container').empty();
        
        if (partners.length === 0) {
            $container.html('<div class="col-span-full p-4 bg-yellow-500/10 text-yellow-500 rounded-lg text-center"><i class="fa-solid fa-face-frown mr-2"></i>ไม่พบครูที่สามารถแลกคาบได้ตามเงื่อนไข (ต้องว่างตรงกันและสอนห้องเดียวกัน)</div>');
            return;
        }

        partners.forEach(partner => {
            let optionsHtml = '';
            partner.swapOptions.forEach(opt => {
                const requestPayload = JSON.stringify({
                    requesterTeacherId: currentUser.teacherId,
                    requesterDay: reqDay, requesterPeriod: reqPeriod, requesterSubjectId: reqSubjectId, requesterClassroomId: reqClassroomId,
                    targetTeacherId: partner.teacher.id,
                    targetDay: opt.day, targetPeriod: opt.period, targetSubjectId: opt.subjectId, targetClassroomId: reqClassroomId
                }).replace(/"/g, '&quot;');
                optionsHtml += `
                    <div class="flex items-center justify-between bg-green-500/10 border border-green-500/20 p-2 rounded-lg mb-2">
                        <span class="text-sm font-medium text-green-600 dark:text-green-400">${opt.subjectCode} (วัน${getDayName(opt.day)} คาบ ${opt.period})</span>
                        <button class="btn btn-primary text-xs py-1 px-2" onclick='requestSwap(${requestPayload})'><i class="fa-solid fa-right-left mr-1"></i>ขอแลกคาบ</button>
                    </div>
                `;
            });

            const cardHtml = `
                <div class="bg-orange-500/5 border-2 border-orange-200 dark:border-orange-500/30 rounded-xl p-4 relative">
                    <div class="absolute -top-3 -right-2 bg-orange-500 text-white text-xs px-2 py-1 rounded-full shadow-sm">แลกคาบได้</div>
                    <h4 class="text-lg font-bold text-navy-light mb-1">${partner.teacher.name}</h4>
                    <p class="text-xs text-navy-muted mb-4">เขาสอนห้องนี้ และว่างในคาบที่คุณต้องการ</p>
                    <p class="text-xs font-semibold text-green-600 dark:text-green-400 mb-2">เลือกวิชาแลกคืน:</p>
                    <div>${optionsHtml}</div>
                </div>
            `;
            $container.append(cardHtml);
        });
    }

    function requestSwap(payload) {
        Swal.fire({
            title: 'ยืนยันขอแลกคาบ?',
            html: `คุณต้องการส่งคำขอแลกคาบสอนนี้ใช่หรือไม่<br>ระบบจะแจ้งเตือนไปยังครูท่านนั้นทั้งในระบบและทาง LINE`,
            icon: 'question',
            showCancelButton: true,
            confirmButtonText: 'ส่งคำขอ',
            cancelButtonText: 'ยกเลิก'
        }).then(result => {
            if (result.isConfirmed) {
                showLoading('กำลังส่งคำขอแลกคาบ...');
                google.script.run
                    .withSuccessHandler(response => {
                        handleBackendResponse(response, (res) => {
                            appData.swapRequests = appData.swapRequests || [];
                            appData.swapRequests.push(res.data);
                            Swal.fire('สำเร็จ', 'ส่งคำขอแลกคาบเรียบร้อยแล้ว', 'success');
                            $('#swap-partners-section').addClass('hidden');
                        });
                    })
                    .withFailureHandler(handleBackendFailure)
                    .createSwapRequest(payload, getSessionToken());
            }
        });
    }

    function renderPendingSwapRequests() {
        const $incoming = $('#swap-incoming-requests').empty();
        const $outgoing = $('#swap-outgoing-requests').empty();
        const myTeacherId = currentUser.teacherId;
        const swapRequests = appData.swapRequests || [];

        const incoming = swapRequests.filter(r => r.targetTeacherId === myTeacherId && r.status === 'pending');
        const outgoing = swapRequests.filter(r => r.requesterTeacherId === myTeacherId && r.status === 'pending');

        if (incoming.length === 0) {
            $incoming.html('<p class="text-navy-muted text-sm">ไม่มีคำขอแลกคาบที่รอการตอบรับจากคุณ</p>');
        } else {
            incoming.forEach(r => {
                const requesterName = (appData.teachers.find(t => t.id === r.requesterTeacherId) || {}).name || '-';
                $incoming.append(`
                    <div class="bg-orange-500/10 border border-orange-500/30 rounded-lg p-3 mb-2">
                        <p class="text-sm text-navy-light mb-1"><strong>${requesterName}</strong> ขอแลกคาบกับคุณ</p>
                        <p class="text-xs text-navy-muted mb-2">ของเขา: วัน${getDayName(r.requesterDay)} คาบ ${r.requesterPeriod} &nbsp;⇄&nbsp; ของคุณ: วัน${getDayName(r.targetDay)} คาบ ${r.targetPeriod}</p>
                        <div class="flex gap-2">
                            <button class="btn btn-primary text-xs py-1 px-3 flex-1" onclick="respondSwapRequest('${r.id}', true)"><i class="fa-solid fa-check mr-1"></i>ยินยอม</button>
                            <button class="btn btn-danger text-xs py-1 px-3 flex-1" onclick="respondSwapRequest('${r.id}', false)"><i class="fa-solid fa-xmark mr-1"></i>ปฏิเสธ</button>
                        </div>
                    </div>
                `);
            });
        }

        if (outgoing.length === 0) {
            $outgoing.html('<p class="text-navy-muted text-sm">ไม่มีคำขอแลกคาบที่คุณส่งไปแล้วกำลังรอผล</p>');
        } else {
            outgoing.forEach(r => {
                const targetName = (appData.teachers.find(t => t.id === r.targetTeacherId) || {}).name || '-';
                $outgoing.append(`
                    <div class="bg-navy-main border border-navy-light/50 rounded-lg p-3 mb-2">
                        <p class="text-sm text-navy-light mb-1">ขอแลกคาบกับ <strong>${targetName}</strong></p>
                        <p class="text-xs text-navy-muted">ของคุณ: วัน${getDayName(r.requesterDay)} คาบ ${r.requesterPeriod} &nbsp;⇄&nbsp; ของเขา: วัน${getDayName(r.targetDay)} คาบ ${r.targetPeriod}</p>
                        <span class="text-xs text-yellow-500 mt-1 inline-block"><i class="fa-solid fa-hourglass-half mr-1"></i>รอการตอบรับ</span>
                    </div>
                `);
            });
        }

        // แสดงประวัติที่ตกลงกันแล้ว พร้อมปุ่มพิมพ์เอกสารหลักฐาน
        const $history = $('#swap-agreed-history').empty();
        const agreed = swapRequests.filter(r => (r.requesterTeacherId === myTeacherId || r.targetTeacherId === myTeacherId) && r.status === 'accepted');
        if (agreed.length === 0) {
            $history.html('<p class="text-navy-muted text-sm">ยังไม่มีการแลกคาบที่ตกลงกันแล้ว</p>');
        } else {
            agreed.sort((a, b) => new Date(b.respondedAt) - new Date(a.respondedAt));
            agreed.forEach(r => {
                const requesterName = (appData.teachers.find(t => t.id === r.requesterTeacherId) || {}).name || '-';
                const targetName = (appData.teachers.find(t => t.id === r.targetTeacherId) || {}).name || '-';
                $history.append(`
                    <div class="bg-green-500/10 border border-green-500/20 rounded-lg p-3 mb-2 flex items-center justify-between">
                        <div>
                            <p class="text-sm text-navy-light"><strong>${requesterName}</strong> ⇄ <strong>${targetName}</strong></p>
                            <p class="text-xs text-navy-muted">วัน${getDayName(r.requesterDay)} คาบ ${r.requesterPeriod} แลกกับ วัน${getDayName(r.targetDay)} คาบ ${r.targetPeriod}</p>
                        </div>
                        <button class="btn btn-secondary text-xs py-1 px-3" onclick="printSwapDocument('${r.id}')"><i class="fa-solid fa-print mr-1"></i>พิมพ์หลักฐาน</button>
                    </div>
                `);
            });
        }
    }

    function respondSwapRequest(requestId, accept) {
        Swal.fire({
            title: accept ? 'ยืนยันการยินยอมแลกคาบ?' : 'ยืนยันการปฏิเสธคำขอ?',
            icon: 'question',
            showCancelButton: true,
            confirmButtonText: 'ยืนยัน',
            cancelButtonText: 'ยกเลิก'
        }).then(result => {
            if (result.isConfirmed) {
                showLoading('กำลังดำเนินการ...');
                google.script.run
                    .withSuccessHandler(response => {
                        handleBackendResponse(response, (res) => {
                            const idx = appData.swapRequests.findIndex(r => r.id === requestId);
                            if (idx > -1) appData.swapRequests[idx] = res.data;
                            Swal.fire('สำเร็จ', res.message, 'success');
                            renderPendingSwapRequests();
                        });
                    })
                    .withFailureHandler(handleBackendFailure)
                    .respondToSwapRequest(requestId, accept, getSessionToken());
            }
        });
    }

    function printSwapDocument(requestId) {
        const r = (appData.swapRequests || []).find(req => req.id === requestId);
        if (!r) return;
        const requesterName = (appData.teachers.find(t => t.id === r.requesterTeacherId) || {}).name || '-';
        const targetName = (appData.teachers.find(t => t.id === r.targetTeacherId) || {}).name || '-';
        const reqSubject = appData.subjects.find(s => s.id === r.requesterSubjectId);
        const targetSubject = appData.subjects.find(s => s.id === r.targetSubjectId);
        const schoolName = getSetting('schoolName', 'โรงเรียน');
        const todayStr = new Date().toLocaleDateString('th-TH', { dateStyle: 'long' });
        const schoolLogoId = getSetting('schoolLogoId', '');

        const renderHtml = (logoBase64) => {
            const html = `
                <!DOCTYPE html><html><head><meta charset="UTF-8"><title>หลักฐานการแลกคาบสอน</title>
                <link href="https://fonts.googleapis.com/css2?family=Sarabun:wght@400;600;700&display=swap" rel="stylesheet">
                <style>
                    body { font-family: 'Sarabun', 'TH SarabunPSK', Arial, sans-serif; font-size: 16pt; padding: 40px; color: #000; }
                    .header-title { font-size: 20pt; font-weight: bold; text-align: center; margin-bottom: 30px; }
                    table { width: 100%; border-collapse: collapse; margin: 20px 0; }
                    th, td { border: 1px solid #000; padding: 10px; text-align: center; }
                    th { background: #f0f0f0; }
                    .sig-table { border: none; margin-top: 60px; }
                    .sig-table td { border: none; text-align: center; padding: 20px; font-size: 16pt; }
                </style></head>
                <body>
                    <div class="header-title">
                        ${logoBase64 ? `<img src="${logoBase64}" style="height: 60px; display: block; margin: 0 auto 10px auto;">` : ''}
                        หลักฐานการแลกคาบสอน<br><span style="font-size:14pt; font-weight:normal;">${schoolName}</span>
                    </div>
                    <p>วันที่ทำหลักฐาน: ${todayStr}</p>
                    <table>
                        <tr><th>ครูผู้แลก</th><th>วัน/คาบเดิม</th><th>วิชาเดิม</th></tr>
                        <tr><td>${requesterName}</td><td>วัน${getDayName(r.requesterDay)} คาบ ${r.requesterPeriod}</td><td>${reqSubject ? reqSubject.name : '-'}</td></tr>
                        <tr><td>${targetName}</td><td>วัน${getDayName(r.targetDay)} คาบ ${r.targetPeriod}</td><td>${targetSubject ? targetSubject.name : '-'}</td></tr>
                    </table>
                    <p>ทั้งสองฝ่ายตกลงแลกเปลี่ยนคาบสอนดังกล่าวข้างต้น โดยยินยอมพร้อมใจกันทั้งสองฝ่าย</p>
                    <table class="sig-table">
                        <tr>
                            <td>ลงชื่อ ......................................<br>( ${requesterName} )<br>ผู้ขอแลกคาบ</td>
                            <td>ลงชื่อ ......................................<br>( ${targetName} )<br>ผู้ยินยอมแลกคาบ</td>
                        </tr>
                    </table>
                    <script>window.onload = function() { setTimeout(function() { window.print(); }, 500); };<\/script>
                </body></html>
            `;
            const printWindow = window.open('', '_blank');
            printWindow.document.write(html);
            printWindow.document.close();
        };

        if (schoolLogoId) {
            showLoading('กำลังเตรียมเอกสาร...');
            google.script.run
                .withSuccessHandler(res => {
                    hideLoading();
                    renderHtml(res && res.status === 'success' ? res.base64 : '');
                })
                .withFailureHandler(() => {
                    hideLoading();
                    renderHtml('');
                })
                .getLogoBase64(schoolLogoId);
        } else {
            renderHtml('');
        }
    }

    function getDayName(dayKey) {
        const days = { 'MON': 'จันทร์', 'TUE': 'อังคาร', 'WED': 'พุธ', 'THU': 'พฤหัสบดี', 'FRI': 'ศุกร์' };
        return days[dayKey] || '';
    }



    function populateSubstitutionForm() {
        const $teacherSelect = $('#absent-teacher-id');
        if ($teacherSelect.hasClass("select2-hidden-accessible")) {
            $teacherSelect.select2('destroy');
        }
        $teacherSelect.empty().append('<option value="">-- เลือกครู --</option>');
        getUniqueTeachersPreferringScheduled().forEach(t => $teacherSelect.append(`<option value="${escapeHtml(t.id)}">${escapeHtml(t.name)}</option>`));
        $teacherSelect.select2({ width: '100%' });
        $('#absence-date').val(new Date().toISOString().split('T')[0]);
        $('#assignment-schedule-section').addClass('hidden');
    }

    function displayAssignmentSchedule() {
        const absentTeacherId = $('#absent-teacher-id').val();
        const absenceDate = $('#absence-date').val();
        if (!absentTeacherId || !absenceDate) return;

        const dayOfWeek = getDayOfWeek(absenceDate);
        const absentTeacher = appData.teachers.find(t => t.id === absentTeacherId);
        const absentScheduleForDay = appData.schedules.filter(s => s.teacherId === absentTeacherId && s.day === dayOfWeek).sort((a, b) => a.period - b.period);

        const $assignmentTableBody = $('#assignment-table-body').empty();

        if (absentScheduleForDay.length === 0) {
            Swal.fire('ไม่มีคาบสอน', `ครู ${absentTeacher.name} ไม่มีตารางสอนในวันที่เลือก`, 'info');
            $('#assignment-schedule-section').addClass('hidden');
            return;
        }

        const laFilter = $('#substitute-filter-la').html('<option value="">ทุกกลุ่มสาระฯ</option>');
        appData.learningAreas.forEach(la => laFilter.append(`<option value="${la.id}">${la.name}</option>`));

        const levelFilter = $('#substitute-filter-level').html('<option value="">ทุกระดับชั้น</option>');
        const uniqueLevels = [...new Set(appData.subjects.map(s => s.level))].sort();
        uniqueLevels.forEach(level => levelFilter.append(`<option value="${level}">${level}</option>`));

        const redrawAssignmentTable = () => {
            $assignmentTableBody.empty();
            const selectedLA = $('#substitute-filter-la').val();
            const selectedLevel = $('#substitute-filter-level').val();

            absentScheduleForDay.forEach(schedule => {
                const subject = appData.subjects.find(s => s.id === schedule.subjectId);
                const classroom = appData.classrooms.find(c => c.id === schedule.classroomId);

                const busyTeacherIds = new Set();
                appData.schedules.forEach(s => {
                    if (s.day === dayOfWeek && s.period == schedule.period) busyTeacherIds.add(s.teacherId);
                });
                appData.substitutions.forEach(s => {
                    if (s.date === absenceDate && s.period == schedule.period) busyTeacherIds.add(s.substituteTeacherId);
                });

                let availableTeachers = appData.teachers.filter(t => t.id !== absentTeacherId && !busyTeacherIds.has(t.id));

                if (selectedLA) {
                    availableTeachers = availableTeachers.filter(t => t.primaryLearningAreaId === selectedLA);
                }
                if (selectedLevel) {
                    availableTeachers = availableTeachers.filter(teacher => {
                        return appData.schedules.some(ts => {
                            if (ts.teacherId !== teacher.id) return false;
                            const sub = appData.subjects.find(s => s.id === ts.subjectId);
                            return sub && sub.level === selectedLevel;
                        });
                    });
                }

                const teachersWithSubInfo = availableTeachers.map(teacher => {
                    const teacherSubs = appData.substitutions.filter(s => s.substituteTeacherId === teacher.id);
                    const subCount = teacherSubs.length;
                    let lastSubDate = null;
                    if (subCount > 0) {
                        teacherSubs.sort((a, b) => new Date(b.date) - new Date(a.date));
                        lastSubDate = teacherSubs[0].date;
                    }
                    return { ...teacher, subCount, lastSubDate };
                });

                // จัดลำดับความสำคัญ: ครูที่สอนตรงระดับชั้นของคาบนี้ (จาก gradeLevels ที่บันทึกไว้) ให้ขึ้นก่อนเสมอ
                // ถ้าไม่มีครูที่ตรงเลย ค่อย fallback ไปใช้รายชื่อครูว่างทั้งหมดตามระบบแนะนำเดิม (เรียงตามความเป็นธรรม)
                const periodLevel = subject ? subject.level : '';
                teachersWithSubInfo.forEach(t => {
                    const teacherLevels = (t.gradeLevels || '').toString().split(',').map(v => v.trim()).filter(Boolean);
                    t.isLevelMatch = periodLevel ? teacherLevels.includes(periodLevel) : false;
                    // ครูเวรขายของจะขายของในคาบที่ 3 ของวันเวร จึงไม่ควรถูกเลือกจัดสอนแทนในคาบที่ 3 เป็นอันดับแรก
                    // (ยังคงเลือกได้ถ้าจำเป็นจริงๆ แค่ถูกจัดไว้ท้ายสุด)
                    const shopDutyDays = (t.shopDutyDays || '').toString().split(',').map(v => v.trim()).filter(Boolean);
                    t.isOnShopDuty = (String(schedule.period) === '3') && shopDutyDays.includes(dayOfWeek);
                });

                teachersWithSubInfo.sort((a, b) => {
                    if (a.isOnShopDuty && !b.isOnShopDuty) return 1;
                    if (b.isOnShopDuty && !a.isOnShopDuty) return -1;
                    if (a.isLevelMatch && !b.isLevelMatch) return -1;
                    if (b.isLevelMatch && !a.isLevelMatch) return 1;
                    if (a.subCount === 0 && b.subCount > 0) return -1;
                    if (b.subCount === 0 && a.subCount > 0) return 1;
                    if (a.lastSubDate && b.lastSubDate) return new Date(a.lastSubDate) - new Date(b.lastSubDate);
                    if (a.subCount === 0 && b.subCount === 0) return a.name.localeCompare(b.name, 'th');
                    return 0;
                });

                let teacherOptions = '<option value="">-- เลือกครู --</option>';
                const matchedTeachers = teachersWithSubInfo.filter(t => t.isLevelMatch && !t.isOnShopDuty);
                const otherTeachers = teachersWithSubInfo.filter(t => !t.isLevelMatch && !t.isOnShopDuty);
                const shopDutyTeachers = teachersWithSubInfo.filter(t => t.isOnShopDuty);
                const buildOption = (t) => {
                    let subInfoText = ' (ยังไม่เคยสอนแทน)';
                    if (t.subCount > 0) {
                        const formattedDate = new Date(t.lastSubDate).toLocaleDateString('th-TH');
                        subInfoText = ` (สอนแทน ${t.subCount} ครั้ง, ล่าสุด: ${formattedDate})`;
                    }
                    return `<option value="${t.id}">${t.isLevelMatch ? '⭐ ' : ''}${t.name}${subInfoText}</option>`;
                };
                if (matchedTeachers.length > 0) {
                    teacherOptions += `<optgroup label="ตรงระดับชั้นที่สอน">${matchedTeachers.map(buildOption).join('')}</optgroup>`;
                }
                if (otherTeachers.length > 0) {
                    teacherOptions += `<optgroup label="${matchedTeachers.length > 0 ? 'ครูท่านอื่นที่ว่าง' : 'ครูที่ว่าง'}">${otherTeachers.map(buildOption).join('')}</optgroup>`;
                }
                if (shopDutyTeachers.length > 0) {
                    teacherOptions += `<optgroup label="ครูเวรขายของ (เลือกเฉพาะกรณีจำเป็น)">${shopDutyTeachers.map(buildOption).join('')}</optgroup>`;
                }

                const row = `<tr class="table-row-hover" data-period="${schedule.period}" data-subject-id="${schedule.subjectId}" data-classroom-id="${schedule.classroomId}"><td class="py-3 px-4 text-center">${schedule.period}</td><td class="py-3 px-4 text-left">${subject?.name || 'N/A'}</td><td class="py-3 px-4 text-left">${classroom?.name || 'N/A'}</td><td class="py-3 px-4 text-left"><select class="substitute-teacher-select w-full py-2 px-3">${teacherOptions}</select></td></tr>`;
                $assignmentTableBody.append(row);
            });
        };
        $('.sub-filter').off('change').on('change', redrawAssignmentTable);
        redrawAssignmentTable();
        $('#assignment-schedule-section').removeClass('hidden');
    }

    function assignAndNotify() {
        const substitutionsToCreate = [];
        const absentTeacherId = $('#absent-teacher-id').val();
        const absenceDate = $('#absence-date').val();
        const absenceReason = $('#absence-reason').val();
        let hasUnassigned = false;

        $('#assignment-table-body tr').each(function () {
            const $row = $(this);
            const substituteTeacherId = $row.find('.substitute-teacher-select').val();
            if (substituteTeacherId) {
                substitutionsToCreate.push({
                    absentTeacherId: absentTeacherId, date: absenceDate,
                    period: $row.data('period'), subjectId: $row.data('subject-id'),
                    classroomId: $row.data('classroom-id'), substituteTeacherId: substituteTeacherId,
                    reason: absenceReason
                });
            } else { hasUnassigned = true; }
        });

        if (substitutionsToCreate.length === 0) {
            Swal.fire('ยังไม่ได้เลือกครู', 'กรุณาเลือกครูสอนแทนอย่างน้อย 1 คาบ', 'warning');
            return;
        }

        const processAssignment = () => {
            showLoading("กำลังมอบหมายและแจ้งเตือน...");
            google.script.run
                .withSuccessHandler(response => {
                    handleBackendResponse(response, (res) => {
                        if (res.data && Array.isArray(res.data)) {
                            appData.substitutions.push(...res.data);
                        }
                        $('#absence-form')[0].reset();
                        $('#absent-teacher-id').val('').trigger('change');
                        $('#assignment-schedule-section').addClass('hidden');
                        updateDashboard();
                        renderNotifications();

                        const createdIds = (res.data || []).map(d => d.id);
                        Swal.fire({
                            title: 'สำเร็จ!',
                            text: 'บันทึกการสอนแทนเรียบร้อยแล้ว (ยังไม่ได้ส่ง LINE จนกว่าคุณจะกดปุ่มส่ง)',
                            icon: 'success',
                            showDenyButton: true,
                            showCancelButton: true,
                            confirmButtonText: '<i class="fa-solid fa-file-invoice mr-2"></i>สร้างใบสอนแทน',
                            denyButtonText: '<i class="fa-brands fa-line mr-2"></i>ส่งแจ้งเตือน LINE ครูสอนแทน',
                            denyButtonColor: '#16a34a',
                            cancelButtonText: 'ปิด'
                        }).then((result) => {
                            if (result.isConfirmed) {
                                printDocument(createdIds);
                            } else if (result.isDenied) {
                                sendSubLineNotification(createdIds);
                            }
                        });
                    });
                })
                .withFailureHandler(handleBackendFailure)
                .createSubstitutions(substitutionsToCreate, getSessionToken());
        };

        if (hasUnassigned) {
            Swal.fire({
                title: 'มีคาบที่ยังไม่ได้มอบหมาย', text: 'คุณต้องการดำเนินการต่อเฉพาะคาบที่เลือกไว้หรือไม่?',
                icon: 'question', showCancelButton: true, confirmButtonText: 'ใช่, ดำเนินการต่อ', cancelButtonText: 'ยกเลิก'
            }).then((result) => { if (result.isConfirmed) { processAssignment(); } });
        } else { processAssignment(); }
    }

    function renderNotifications() {
        const $list = $('#notification-list').empty();
        const myNotifications = appData.notifications.filter(n => n.userId === currentUser.id).sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
        const unreadCount = myNotifications.filter(n => !n.isRead).length;
        $('#notification-badge').text(unreadCount).toggle(unreadCount > 0);
        if (myNotifications.length === 0) {
            $list.html('<p class="text-center text-navy-muted p-4">ไม่มีการแจ้งเตือน</p>'); return;
        }
        myNotifications.forEach(n => {
            const timeAgo = new Date(n.timestamp).toLocaleString('th-TH');
            const isReadClass = n.isRead ? '' : 'bg-sky-500/10';
            const html = `<div class="p-3 rounded-md hover:bg-navy-main transition-colors ${isReadClass}" data-id="${n.id}"><p class="text-sm text-navy-light">${n.message}</p><p class="text-xs text-navy-muted mt-1">${timeAgo}</p></div>`;
            $list.append(html);
        });
    }

    function renderAllSubstitutions() {
        const section = $('#all-substitutions').empty();
        const content = `<div class="bg-navy-card p-6 rounded-xl shadow-lg">
                <div class="flex flex-col sm:flex-row justify-between items-start sm:items-center mb-4 gap-4">
                    <h2 class="text-2xl font-semibold text-navy-light">ประวัติการสอนแทนทั้งหมด</h2>
                    <button id="download-history-csv-btn" class="btn btn-secondary text-sm"><i class="fa-solid fa-file-csv mr-2"></i>ดาวน์โหลด (CSV)</button>
                </div>
                <div class="mb-4 grid grid-cols-1 md:grid-cols-3 gap-4 border-t border-navy-light pt-4">
                    <div><label for="sub-history-filter-date" class="block text-navy-muted text-sm font-bold mb-1">กรองตามวันที่</label><input type="date" id="sub-history-filter-date" class="w-full py-2 px-3"></div>
                    <div><label for="sub-history-filter-absent" class="block text-navy-muted text-sm font-bold mb-1">กรองตามครูที่ขาด</label><select id="sub-history-filter-absent" class="w-full py-2 px-3"></select></div>
                    <div><label for="sub-history-filter-sub" class="block text-navy-muted text-sm font-bold mb-1">กรองตามครูที่สอนแทน</label><select id="sub-history-filter-sub" class="w-full py-2 px-3"></select></div>
                </div>
                <div id="all-substitutions-table-container" class="overflow-x-auto"></div>
                <div id="sub-history-pagination-container" class="hidden mt-4 flex flex-col sm:flex-row justify-between items-center gap-4"></div>
            </div>`;
        section.html(content);

        const state = listManagementState.substitutions;
        $('#sub-history-filter-date').val(state.filterDate);
        const absentSelect = $('#sub-history-filter-absent').html('<option value="">ครูที่ขาดทั้งหมด</option>');
        const subSelect = $('#sub-history-filter-sub').html('<option value="">ครูสอนแทนทั้งหมด</option>');
        (appData.teachers || []).forEach(t => {
            const option = `<option value="${escapeHtml(t.id)}">${escapeHtml(t.name)}</option>`;
            absentSelect.append(option);
            subSelect.append(option);
        });
        absentSelect.val(state.filterAbsent);
        subSelect.val(state.filterSub);

        $('#download-history-csv-btn').on('click', downloadAllSubstitutionsCSV);
        $('#sub-history-filter-date, #sub-history-filter-absent, #sub-history-filter-sub').on('change', function () {
            state.filterDate = $('#sub-history-filter-date').val();
            state.filterAbsent = $('#sub-history-filter-absent').val();
            state.filterSub = $('#sub-history-filter-sub').val();
            state.currentPage = 1;
            renderAllSubstitutionsTable();
        });
        renderAllSubstitutionsTable();
    }

    function sendSubLineNotification(substitutionIds) {
        if (!substitutionIds || substitutionIds.length === 0) return;
        showLoading('กำลังส่งแจ้งเตือนเข้า LINE ครูสอนแทน...');
        google.script.run
            .withSuccessHandler(response => {
                handleBackendResponse(response, (res) => {
                    Swal.fire('ส่งแจ้งเตือน LINE สำเร็จ', res.message || 'ส่งข้อความถึงครูสอนแทนแล้ว', 'success');
                });
            })
            .withFailureHandler(handleBackendFailure)
            .sendSubstitutionLineAlert(substitutionIds, getSessionToken());
    }

    function renderAllSubstitutionsTable() {
        const state = listManagementState.substitutions;
        let filteredSubs = [...appData.substitutions];
        if (state.filterDate) filteredSubs = filteredSubs.filter(s => s.date && s.date.startsWith(state.filterDate));
        if (state.filterAbsent) filteredSubs = filteredSubs.filter(s => s.absentTeacherId === state.filterAbsent);
        if (state.filterSub) filteredSubs = filteredSubs.filter(s => s.substituteTeacherId === state.filterSub);

        filteredSubs.sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));

        const totalItems = filteredSubs.length;
        const totalPages = Math.ceil(totalItems / state.perPage);
        const startIndex = (state.currentPage - 1) * state.perPage;
        const paginatedSubs = filteredSubs.slice(startIndex, startIndex + state.perPage);

        let table = `<table class="min-w-full text-sm"><thead class="table-header text-navy-muted uppercase"><tr>
                <th class="py-3 px-4 text-left">วันที่</th>
                <th class="py-3 px-4 text-center">คาบ</th>
                <th class="py-3 px-4 text-left">ครูที่ขาด</th>
                <th class="py-3 px-4 text-left">ครูที่สอนแทน</th>
                <th class="py-3 px-4 text-left">วิชา/ห้อง</th>
                <th class="py-3 px-4 text-left">เหตุผล</th>
                <th class="py-3 px-4 text-center">การกระทำ</th>
            </tr></thead><tbody class="text-navy-light">`;
        if (paginatedSubs.length === 0) {
            table += `<tr><td colspan="7" class="text-center py-4 text-navy-muted">ไม่พบข้อมูลตามเงื่อนไข</td></tr>`;
        } else {
            paginatedSubs.forEach(s => {
                const absentTeacher = appData.teachers.find(t => t.id === s.absentTeacherId)?.name || 'N/A';
                const subTeacher = appData.teachers.find(t => t.id === s.substituteTeacherId)?.name || 'N/A';
                const subject = appData.subjects.find(sub => sub.id === s.subjectId)?.name || 'N/A';
                const classroom = appData.classrooms.find(c => c.id === s.classroomId)?.name || 'N/A';
                
                const isSwap = s.reason === 'แลกคาบ' || s.reason?.includes('แลกคาบ');
                let printBtn = '';
                let lineBtn = '';
                if (!isSwap) {
                    printBtn = `<button class="text-sky-400 hover:text-sky-300" title="พิมพ์ใบสอนแทน" onclick="printDocument(['${s.id}'])"><i class="fa-solid fa-print"></i></button>`;
                    lineBtn = `<button class="text-emerald-400 hover:text-emerald-300" title="ส่งแจ้งเตือนเข้า LINE ครูสอนแทน" onclick="sendSubLineNotification(['${s.id}'])"><i class="fa-brands fa-line"></i></button>`;
                }
                table += `<tr class="table-row-hover">
                        <td class="py-3 px-4">${formatDateThai(s.date)}</td>
                        <td class="py-3 px-4 text-center">${s.period}</td>
                        <td class="py-3 px-4">${absentTeacher}</td>
                        <td class="py-3 px-4">${subTeacher}</td>
                        <td class="py-3 px-4">${subject} (${classroom})</td>
                        <td class="py-3 px-4">${s.reason || '-'}</td>
                        <td class="py-3 px-4 text-center">
                            <div class="flex item-center justify-center space-x-3">
                                ${lineBtn}
                                ${printBtn}
                                <button class="text-sky-400 hover:text-sky-300" title="แก้ไข" onclick="openModal('substitutions', '${s.id}')"><i class="fa-solid fa-pencil"></i></button>
                                <button class="text-red-400 hover:text-red-300" title="ลบ" onclick="deleteItem('substitutions', '${s.id}')"><i class="fa-solid fa-trash-can"></i></button>
                            </div>
                        </td>
                    </tr>`;
            });
        }
        table += '</tbody></table>';
        $('#all-substitutions-table-container').html(table);
        renderPagination('substitutions', totalPages, state.currentPage, $('#sub-history-pagination-container'));
    }

    // --- CSV Functions ---
    function downloadAllSubstitutionsCSV() {
        let filteredSubs = [...appData.substitutions];
        const filterDate = $('#sub-history-filter-date').val();
        const filterAbsent = $('#sub-history-filter-absent').val();
        const filterSub = $('#sub-history-filter-sub').val();
        if (filterDate) filteredSubs = filteredSubs.filter(s => s.date && s.date.startsWith(filterDate));
        if (filterAbsent) filteredSubs = filteredSubs.filter(s => s.absentTeacherId === filterAbsent);
        if (filterSub) filteredSubs = filteredSubs.filter(s => s.substituteTeacherId === filterSub);
        if (filteredSubs.length === 0) {
            Swal.fire('ไม่มีข้อมูล', 'ไม่พบข้อมูลตามเงื่อนไขที่เลือกเพื่อดาวน์โหลด', 'info');
            return;
        }
        filteredSubs.sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
        downloadSubstitutionCSV(filteredSubs, `substitution-history-${new Date().toISOString().split('T')[0]}.csv`);
    }

    function downloadSubstitutionCSV(substitutions, filename) {
        const headers = ['date', 'period', 'absent_teacher', 'substitute_teacher', 'subject', 'classroom', 'reason'];
        const rows = substitutions.map(sub => {
            const absentTeacher = appData.teachers.find(t => t.id === sub.absentTeacherId)?.name || '';
            const subTeacher = appData.teachers.find(t => t.id === sub.substituteTeacherId)?.name || '';
            const subject = appData.subjects.find(s => s.id === sub.subjectId)?.name || '';
            const classroom = appData.classrooms.find(c => c.id === sub.classroomId)?.name || '';
            return [sub.date, sub.period, absentTeacher, subTeacher, subject, classroom, sub.reason];
        });
        const csvContent = [headers, ...rows].map(e => e.map(escapeCsvField).join(",")).join("\r\n");
        downloadCSV(csvContent, filename);
    }

    function downloadCSV(csvContent, filename) {
        const blob = new Blob(["\uFEFF" + csvContent], { type: 'text/csv;charset=utf-8;' });
        const link = document.createElement("a");
        if (link.download !== undefined) {
            const url = URL.createObjectURL(blob);
            link.setAttribute("href", url); link.setAttribute("download", filename);
            link.style.visibility = 'hidden'; document.body.appendChild(link);
            link.click(); document.body.removeChild(link);
        }
    }

    function exportDataAsCSV(key) {
        const config = listManagementConfig[key];
        if (!config) return;
        const data = appData[config.dataKey];
        let headers, rows;
        switch (key) {
            case 'users':
                headers = ['username', 'password', 'displayName', 'email', 'role', 'primary_learning_area'];
                rows = data.map(user => {
                    let laName = '';
                    if (user.role === 'teacher') {
                        const teacher = appData.teachers.find(t => t.id === user.teacherId);
                        const la = teacher ? appData.learningAreas.find(l => l.id === teacher.primaryLearningAreaId) : null;
                        laName = la ? la.name : '';
                    }
                    return [user.username, '', user.displayName, user.email, user.role, laName];
                });
                break;
            case 'learningAreas':
                headers = ['name'];
                rows = data.map(la => [la.name]);
                break;
            case 'subjects':
                headers = ['code', 'name', 'learningArea', 'level'];
                rows = data.map(subject => {
                    const la = appData.learningAreas.find(l => l.id === subject.learningAreaId);
                    return [subject.code, subject.name, la ? la.name : '', subject.level];
                });
                break;
            case 'classrooms':
                headers = ['code', 'name', 'homeroom_teacher_username'];
                rows = data.map(cr => {
                    const teacher = appData.teachers.find(t => t.id === cr.homeroomTeacherId);
                    const user = teacher ? appData.users.find(u => u.teacherId === teacher.id) : null;
                    return [cr.code, cr.name, user ? user.username : ''];
                });
                break;
            default: return;
        }
        const csvContent = [headers, ...rows].map(e => e.map(escapeCsvField).join(",")).join("\r\n");
        downloadCSV(csvContent, `${key}-export-${new Date().toISOString().split('T')[0]}.csv`);
    }

    function handleCSVImport(event, key) {
        const file = event.target.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = function (e) {
            const text = e.target.result;
            try {
                const { rows } = parseCSV(text);
                if (rows.length === 0) {
                    Swal.fire('ไฟล์ว่าง', 'ไม่พบข้อมูลในไฟล์ CSV', 'warning');
                    return;
                }
                showLoading(`กำลังประมวลผล ${rows.length} รายการ...`);
                const itemsToSave = [];
                let skippedCount = 0;

                const existingUsernames = new Set(appData.users.map(u => u.username && String(u.username).toLowerCase()));

                rows.forEach(row => {
                    let newItem = {};
                    let isValid = true;
                    switch (key) {
                        case 'users':
                            const laUser = appData.learningAreas.find(l => l.name === row.primary_learning_area);
                            if (!row.username || !row.displayName || !row.role) {
                                isValid = false;
                            } else if (existingUsernames.has(String(row.username).toLowerCase())) {
                                isValid = false;
                            } else {
                                newItem = {
                                    username: row.username,
                                    password: row.password || '1234',
                                    displayName: row.displayName,
                                    email: row.email || '',
                                    role: row.role,
                                    primaryLearningAreaId: (row.role === 'teacher' && laUser) ? laUser.id : null
                                };
                            }
                            break;

                        case 'learningAreas':
                            if (!row.name || appData.learningAreas.some(la => la.name && String(la.name).toLowerCase() === String(row.name).toLowerCase())) isValid = false;
                            else newItem = { name: row.name };
                            break;

                        case 'subjects':
                            const laSubject = appData.learningAreas.find(l => l.name === row.learningArea);
                            if (!row.code || !row.name || !laSubject || appData.subjects.some(s => s.code && String(s.code).toLowerCase() === String(row.code).toLowerCase())) isValid = false;
                            else newItem = { code: row.code, name: row.name, learningAreaId: laSubject.id, level: row.level };
                            break;

                        case 'classrooms':
                            const userCr = appData.users.find(u => u.username === row.homeroom_teacher_username);
                            const teacherCr = userCr ? appData.teachers.find(t => t.id === userCr.teacherId) : null;
                            if (!row.code || !row.name || appData.classrooms.some(c => c.code && String(c.code).toLowerCase() === String(row.code).toLowerCase())) isValid = false;
                            else newItem = { code: row.code, name: row.name, homeroomTeacherId: teacherCr ? teacherCr.id : null };
                            break;

                        default:
                            isValid = false;
                    }

                    if (isValid) {
                        itemsToSave.push(newItem);
                    } else {
                        skippedCount++;
                    }
                });

                if (itemsToSave.length > 0) {
                    google.script.run
                        .withSuccessHandler(response => {
                            handleBackendResponse(response, (res) => {
                                Swal.fire({
                                    title: 'นำเข้าสำเร็จ',
                                    html: `เพิ่มข้อมูลใหม่ ${itemsToSave.length} รายการ<br>ข้ามข้อมูลที่ซ้ำ/ไม่สมบูรณ์ ${skippedCount} รายการ`,
                                    icon: 'success'
                                }).then(() => {
                                    initializeApp();
                                });
                            });
                        })
                        .withFailureHandler(handleBackendFailure)
                        .batchImportItems(key, itemsToSave, getSessionToken());
                } else {
                    hideLoading();
                    Swal.fire('นำเข้าข้อมูล', `ไม่มีข้อมูลใหม่ที่สามารถเพิ่มได้ ข้ามข้อมูลที่ซ้ำ/ไม่สมบูรณ์ ${skippedCount} รายการ`, 'info');
                }
            } catch (error) {
                hideLoading();
                Swal.fire('เกิดข้อผิดพลาด', 'ไม่สามารถประมวลผลไฟล์ CSV ได้ กรุณาตรวจสอบรูปแบบไฟล์และหัวข้อคอลัมน์', 'error');
            } finally {
                event.target.value = '';
            }
        };
        reader.readAsText(file, 'UTF-8');
    }

    function parseCSV(text) {
        const lines = text.trim().split(/\r\n|\n/);
        const headers = lines.shift().split(',').map(h => h.trim().replace(/"/g, ''));
        const rows = lines.map(line => {
            const values = line.match(/(".*?"|[^",]+)(?=\s*,|\s*$)/g) || line.split(',');
            return headers.reduce((obj, header, index) => {
                let value = values[index] ? values[index].trim() : '';
                if (value.startsWith('"') && value.endsWith('"')) {
                    value = value.slice(1, -1).replace(/""/g, '"');
                }
                obj[header] = value;
                return obj;
            }, {});
        });
        return { headers, rows };
    }

    // --- REPORTING FUNCTIONS ---
    function generateReports() {
        destroyCharts();
        const $reportsSection = $('#reports').empty();
        let content = '';
        if (currentRole === 'admin' || currentRole === 'academic_head') {
            content = generateAdminReport();
            $reportsSection.html(content);
            renderAdminReportCharts();
        }
        else if (currentRole === 'personnel_head') {
            content = generatePersonnelReport();
            $reportsSection.html(content);
            renderPersonnelReportCharts();
        }
        else if (currentRole === 'teacher') {
            content = generateTeacherReport();
            $reportsSection.html(content);
            renderTeacherReportChart();
        }
    }

    function generatePersonnelReport() {
        return `<div class="bg-navy-card p-6 rounded-xl shadow-lg"><h2 class="text-2xl font-semibold text-navy-light mb-6">รายงานและสถิติการลา</h2><div class="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-8"><div><h3 class="text-xl font-semibold text-navy-light mb-3">10 อันดับผู้ที่ลาบ่อยที่สุด</h3><div class="bg-navy-main p-4 rounded-lg"><canvas id="leaveCountChart"></canvas></div></div><div><h3 class="text-xl font-semibold text-navy-light mb-3">สัดส่วนประเภทการลา</h3><div class="bg-navy-main p-4 rounded-lg"><canvas id="leaveTypeChart"></canvas></div></div></div><div class="mb-8"><h3 class="text-xl font-semibold text-navy-light mb-3">แนวโน้มการลา (30 วันล่าสุด)</h3><div class="bg-navy-main p-4 rounded-lg"><canvas id="leaveOverTimeChart"></canvas></div></div></div>`;
    }

    function renderPersonnelReportCharts() {
        const chartOptions = getChartOptions();
        const leaves = appData.leaves || [];

        // 10 อันดับผู้ที่ลาบ่อยที่สุด
        const leaveCounts = appData.teachers.map(t => ({ name: t.name, count: leaves.filter(l => l.teacherId === t.id).length })).filter(d => d.count > 0).sort((a, b) => b.count - a.count).slice(0, 10);
        const leaveCountCtx = document.getElementById('leaveCountChart').getContext('2d');
        reportCharts.leaveCountChart = new Chart(leaveCountCtx, { type: 'bar', data: { labels: leaveCounts.map(d => d.name), datasets: [{ label: 'จำนวนครั้งที่ลา', data: leaveCounts.map(d => d.count), backgroundColor: 'rgba(236, 72, 153, 0.6)', borderColor: 'rgba(236, 72, 153, 1)', borderWidth: 1 }] }, options: chartOptions });

        // สัดส่วนประเภทการลา
        const typeCounts = {};
        leaves.forEach(l => {
            let typeKey = (l.leaveType || '').trim();
            if (typeKey === 'ป่วย' || typeKey === 'ลาป่วย') typeKey = 'ลาป่วย';
            else if (typeKey === 'กิจส่วนตัว' || typeKey === 'ลากิจส่วนตัว' || typeKey === 'ลากิจ') typeKey = 'ลากิจส่วนตัว';
            else if (typeKey === 'คลอดบุตร' || typeKey === 'ลาคลอดบุตร' || typeKey === 'ลาคลอด') typeKey = 'ลาคลอด';
            else typeKey = 'อื่นๆ';
            typeCounts[typeKey] = (typeCounts[typeKey] || 0) + 1;
        });
        const leaveTypeCtx = document.getElementById('leaveTypeChart').getContext('2d');
        reportCharts.leaveTypeChart = new Chart(leaveTypeCtx, { type: 'pie', data: { labels: Object.keys(typeCounts), datasets: [{ data: Object.values(typeCounts), backgroundColor: ['rgba(239, 68, 68, 0.7)', 'rgba(59, 130, 246, 0.7)', 'rgba(168, 85, 247, 0.7)', 'rgba(148, 163, 184, 0.7)'] }] }, options: chartOptions });

        // แนวโน้มการลา 30 วันล่าสุด
        const leavesByDay = {};
        const thirtyDaysAgo = new Date();
        thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
        leaves.forEach(l => {
            if (new Date(l.leaveDate) >= thirtyDaysAgo) {
                leavesByDay[l.leaveDate] = (leavesByDay[l.leaveDate] || 0) + 1;
            }
        });
        const sortedLeaveDates = Object.keys(leavesByDay).sort((a, b) => new Date(a) - new Date(b));
        const leaveTimeCtx = document.getElementById('leaveOverTimeChart').getContext('2d');
        reportCharts.leaveOverTimeChart = new Chart(leaveTimeCtx, { type: 'line', data: { labels: sortedLeaveDates.map(date => new Date(date).toLocaleDateString('th-TH')), datasets: [{ label: 'จำนวนคนลา', data: sortedLeaveDates.map(date => leavesByDay[date]), fill: false, borderColor: 'rgb(236, 72, 153)', tension: 0.1 }] }, options: chartOptions });
    }

    function generateAdminReport() {
        return `<div class="bg-navy-card p-6 rounded-xl shadow-lg"><h2 class="text-2xl font-semibold text-navy-light mb-6">รายงานและสถิติ</h2><div class="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-8"><div><h3 class="text-xl font-semibold text-navy-light mb-3">10 อันดับครูที่ขาดสอนบ่อยที่สุด</h3><div class="bg-navy-main p-4 rounded-lg"><canvas id="absenceChart"></canvas></div></div><div><h3 class="text-xl font-semibold text-navy-light mb-3">10 อันดับครูที่สอนแทนบ่อยที่สุด</h3><div class="bg-navy-main p-4 rounded-lg"><canvas id="substitutionChart"></canvas></div></div></div><div class="mb-8"><h3 class="text-xl font-semibold text-navy-light mb-3">แนวโน้มการสอนแทน (30 วันล่าสุด)</h3><div class="bg-navy-main p-4 rounded-lg"><canvas id="subsOverTimeChart"></canvas></div></div></div>`;
    }

    function generateTeacherReport() {
        const teacherId = currentUser.teacherId;
        const teacherName = appData.teachers.find(t => t.id === teacherId)?.name || 'ครูผู้สอน';
        const myAbsences = appData.substitutions.filter(s => s.absentTeacherId === teacherId);
        const mySubs = appData.substitutions.filter(s => s.substituteTeacherId === teacherId);
        return `<div class="bg-navy-card p-6 rounded-xl shadow-lg"><h2 class="text-2xl font-semibold text-navy-light mb-4">รายงานส่วนตัวของ ${teacherName}</h2><div class="mb-8"><h3 class="text-xl font-semibold text-navy-light mb-3">สัดส่วนการสอนแทนตามกลุ่มสาระฯ</h3><div class="bg-navy-main p-4 rounded-lg max-w-md mx-auto"><canvas id="teacherSubPieChart"></canvas></div></div><div class="grid grid-cols-1 lg:grid-cols-2 gap-6"><div><h3 class="text-xl font-semibold text-navy-light mb-3">ประวัติการขาดสอนของฉัน (${myAbsences.length} ครั้ง)</h3><div class="bg-navy-main p-4 rounded-lg">${createPersonalHistoryTable(myAbsences, 'absence')}</div></div><div><h3 class="text-xl font-semibold text-navy-light mb-3">ประวัติการสอนแทนของฉัน (${mySubs.length} ครั้ง)</h3><div class="bg-navy-main p-4 rounded-lg">${createPersonalHistoryTable(mySubs, 'substitution')}</div></div></div></div>`;
    }

    function createPersonalHistoryTable(data, type) {
        if (data.length === 0) return '<p class="text-navy-muted p-4 text-center">ไม่มีประวัติ</p>';
        let headers = type === 'absence' ? ["วันที่", "คาบ", "ครูสอนแทน", "เหตุผล", "พิมพ์"] : ["วันที่", "คาบ", "วิชาที่สอนแทน", "แทนครู", "พิมพ์"];
        let table = `<div class="overflow-x-auto"><table class="min-w-full text-sm"><thead class="text-navy-muted uppercase"><tr>` + headers.map(h => `<th class="py-2 px-3 text-left">${h}</th>`).join('') + '</tr></thead><tbody>';
        data.sort((a, b) => new Date(b.date) - new Date(a.date)).forEach(sub => {
            const subTeacher = appData.teachers.find(t => t.id === sub.substituteTeacherId);
            const absentTeacher = appData.teachers.find(t => t.id === sub.absentTeacherId);
            const subject = appData.subjects.find(s => s.id === sub.subjectId);
            table += '<tr class="border-b border-navy-light">';
            const displayDate = formatDateThai(sub.date);
            
            const isSwap = sub.reason === 'แลกคาบ' || sub.reason?.includes('แลกคาบ');
            let printBtnHtml = '';
            if (!isSwap) {
                printBtnHtml = `<button onclick="printDocument(['${sub.id}'])" class="text-sky-400 hover:text-sky-300 font-medium text-xs flex items-center gap-1" title="พิมพ์ใบสอนแทน"><i class="fa-solid fa-print"></i> ใบสอนแทน</button>`;
            }
            
            if (type === 'absence') { table += `<td class="py-2 px-3">${displayDate}</td><td class="py-2 px-3 text-center">${sub.period}</td><td class="py-2 px-3">${subTeacher?.name || 'N/A'}</td><td class="py-2 px-3">${sub.reason || '-'}</td><td class="py-2 px-3">${printBtnHtml}</td>`; }
            else { table += `<td class="py-2 px-3">${displayDate}</td><td class="py-2 px-3 text-center">${sub.period}</td><td class="py-2 px-3">${subject?.name || 'กิจกรรม'}</td><td class="py-2 px-3">${absentTeacher?.name || 'N/A'}</td><td class="py-2 px-3">${printBtnHtml}</td>`; }
            table += '</tr>';
        });
        return table + '</tbody></table></div>';
    }

    function getChartOptions() {
        const isLightMode = $('html').hasClass('light-mode');
        const textColor = isLightMode ? '#1e293b' : '#e2e8f0';
        const gridColor = isLightMode ? 'rgba(100, 116, 139, 0.1)' : 'rgba(148, 163, 184, 0.2)';
        return { responsive: true, maintainAspectRatio: false, plugins: { legend: { labels: { color: textColor } } }, scales: { x: { ticks: { color: textColor }, grid: { color: gridColor } }, y: { ticks: { color: textColor }, grid: { color: gridColor } } } };
    }

    function renderAdminReportCharts() {
        const chartOptions = getChartOptions();
        const absenceCounts = appData.teachers.map(t => ({ name: t.name, count: appData.substitutions.filter(s => s.absentTeacherId === t.id).length })).sort((a, b) => b.count - a.count).slice(0, 10);
        const absenceCtx = document.getElementById('absenceChart').getContext('2d');
        reportCharts.absenceChart = new Chart(absenceCtx, { type: 'bar', data: { labels: absenceCounts.map(d => d.name), datasets: [{ label: 'จำนวนครั้งที่ขาด', data: absenceCounts.map(d => d.count), backgroundColor: 'rgba(239, 68, 68, 0.6)', borderColor: 'rgba(239, 68, 68, 1)', borderWidth: 1 }] }, options: chartOptions });
        const subCounts = appData.teachers.map(t => ({ name: t.name, count: appData.substitutions.filter(s => s.substituteTeacherId === t.id).length })).sort((a, b) => b.count - a.count).slice(0, 10);
        const subCtx = document.getElementById('substitutionChart').getContext('2d');
        reportCharts.substitutionChart = new Chart(subCtx, { type: 'bar', data: { labels: subCounts.map(d => d.name), datasets: [{ label: 'จำนวนครั้งที่สอนแทน', data: subCounts.map(d => d.count), backgroundColor: 'rgba(59, 130, 246, 0.6)', borderColor: 'rgba(59, 130, 246, 1)', borderWidth: 1 }] }, options: chartOptions });
        const subsByDay = {};
        const thirtyDaysAgo = new Date();
        thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
        appData.substitutions.forEach(sub => {
            if (new Date(sub.date) >= thirtyDaysAgo) {
                subsByDay[sub.date] = (subsByDay[sub.date] || 0) + 1;
            }
        });
        const sortedDates = Object.keys(subsByDay).sort((a, b) => new Date(a) - new Date(b));
        const timeCtx = document.getElementById('subsOverTimeChart').getContext('2d');
        reportCharts.subsOverTimeChart = new Chart(timeCtx, { type: 'line', data: { labels: sortedDates.map(date => new Date(date).toLocaleDateString('th-TH')), datasets: [{ label: 'จำนวนการสอนแทน', data: sortedDates.map(date => subsByDay[date]), fill: false, borderColor: 'rgb(75, 192, 192)', tension: 0.1 }] }, options: chartOptions });
    }

    function renderTeacherReportChart() {
        const mySubs = appData.substitutions.filter(s => s.substituteTeacherId === currentUser.teacherId);
        if (mySubs.length === 0) return;
        const subsByLA = mySubs.reduce((acc, sub) => {
            const subject = appData.subjects.find(s => s.id === sub.subjectId);
            const la = subject ? appData.learningAreas.find(l => l.id === subject.learningAreaId) : null;
            const laName = la ? la.name : 'ไม่ระบุ';
            acc[laName] = (acc[laName] || 0) + 1;
            return acc;
        }, {});
        const pieCtx = document.getElementById('teacherSubPieChart').getContext('2d');
        reportCharts.teacherSubPieChart = new Chart(pieCtx, {
            type: 'doughnut', data: { labels: Object.keys(subsByLA), datasets: [{ label: 'การสอนแทน', data: Object.values(subsByLA), backgroundColor: ['rgba(255, 99, 132, 0.7)', 'rgba(54, 162, 235, 0.7)', 'rgba(255, 206, 86, 0.7)', 'rgba(75, 192, 192, 0.7)', 'rgba(153, 102, 255, 0.7)', 'rgba(255, 159, 64, 0.7)', 'rgba(199, 199, 199, 0.7)', 'rgba(83, 102, 255, 0.7)'], }] },
            options: { responsive: true, plugins: { legend: { position: 'top', labels: { color: getChartOptions().plugins.legend.labels.color } } } }
        });
    }

    function destroyCharts() { Object.values(reportCharts).forEach(chart => chart.destroy()); reportCharts = {}; }


    function printDocument(substitutionIds) {
        const subsToReport = appData.substitutions.filter(s => substitutionIds.includes(s.id));
        if (subsToReport.length === 0) return;

        const firstSub = subsToReport[0];
        const dateObj = new Date(firstSub.date + 'T12:00:00');
        const dateStr = dateObj.toLocaleDateString('th-TH', { dateStyle: 'full' });

        const currentUserEmail = currentUser.email;
        const organizingUser = appData.users.find(u => u.email === currentUserEmail);
        const organizingTeacherName = organizingUser ? organizingUser.displayName : 'ฝ่ายวิชาการ';

        const getSetting = (key, defaultVal = '') => appData.settings?.find(st => st.key === key)?.value || defaultVal;
        const schoolLogoId = getSetting('schoolLogoId', '');
        const schoolName = getSetting('schoolName', 'โรงเรียนบ้านประถมศึกษา');
        const departmentName = getSetting('departmentName', 'สำนักงานเขตพื้นที่การศึกษาประถมศึกษา');
        const academicHeadName = getSetting('academicHeadName', 'นางสาวรุ่งนภา สุธา');
        const deputyDirectorName = getSetting('deputyDirectorName', 'นางสาวกอบกุล เนื้อแก้ว');
        const directorName = getSetting('directorName', 'นายประการณ์ จันพุฒ');

        const substitutionsForTemplate = subsToReport
            .sort((a, b) => a.period - b.period)
            .map(sub => {
                const absentTeacher = appData.teachers.find(t => t.id === sub.absentTeacherId);
                const subTeacher = appData.teachers.find(t => t.id === sub.substituteTeacherId);
                const subject = appData.subjects.find(s => s.id === sub.subjectId);
                const classroom = appData.classrooms.find(c => c.id === sub.classroomId);
                return {
                    subjectName: subject ? subject.name : 'N/A',
                    absentTeacherName: absentTeacher ? absentTeacher.name : 'N/A',
                    period: String(sub.period),
                    classroomName: classroom ? classroom.name : 'N/A',
                    subTeacherName: subTeacher ? subTeacher.name : 'N/A'
                };
            });

        const renderHtml = (logoBase64) => {
            let html = '';
            const rowsPerPage = 15;
            
            for (let i = 0; i < substitutionsForTemplate.length; i += rowsPerPage) {
                const pageData = substitutionsForTemplate.slice(i, i + rowsPerPage);
                const isLastPage = (i + rowsPerPage) >= substitutionsForTemplate.length;
                
                html += `
                    <div class="doc-page" style="page-break-after: ${isLastPage ? 'auto' : 'always'};">
                        <div class="doc-header">
                            ${logoBase64 ? `<img src="${logoBase64}" style="height: 54px; display: block; margin: 0 auto 8px auto;">` : ''}
                            <div style="font-size: 16pt; font-weight: 700; line-height: 1.25; margin: 0;">${schoolName}</div>
                            <div style="font-size: 13.5pt; font-weight: 600; line-height: 1.25; margin: 0;">${departmentName}</div>
                            <div style="font-size: 13.5pt; font-weight: 600; line-height: 1.25; margin: 0;">ประจำ ${dateStr}</div>
                        </div>
                        <table class="sub-table">
                            <colgroup>
                                <col style="width: 17%;">
                                <col style="width: 24%;">
                                <col style="width: 7%;">
                                <col style="width: 8%;">
                                <col style="width: 24%;">
                                <col style="width: 11%;">
                                <col style="width: 9%;">
                            </colgroup>
                            <thead>
                                <tr>
                                    <th>วิชา</th>
                                    <th>ครูประจำวิชา</th>
                                    <th>คาบที่</th>
                                    <th>ห้อง</th>
                                    <th>ครูที่แทน</th>
                                    <th>ลงชื่อ</th>
                                    <th>หมายเหตุ</th>
                                </tr>
                            </thead>
                            <tbody>
                `;

                pageData.forEach(sub => {
                    html += `
                            <tr>
                                <td>${sub.subjectName}</td>
                                <td>${sub.absentTeacherName}</td>
                                <td class="tc">${sub.period}</td>
                                <td class="tc">${sub.classroomName}</td>
                                <td>${sub.subTeacherName}</td>
                                <td></td>
                                <td></td>
                            </tr>
                        `;
                });

                html += `
                            </tbody>
                        </table>
                        <div class="doc-signatures">
                            <div class="sig-item">
                                1. ลงชื่อ ............................................................<br>
                                ( ${academicHeadName} )<br>
                                หัวหน้าวิชาการ
                            </div>
                            <div class="sig-item">
                                2. ลงชื่อ ............................................................<br>
                                ( ${deputyDirectorName} )<br>
                                รองผู้อำนวยการโรงเรียน
                            </div>
                            <div class="sig-item">
                                3. ลงชื่อ ............................................................<br>
                                ( ${directorName} )<br>
                                ผู้อำนวยการโรงเรียน
                            </div>
                        </div>
                    </div>
                `;
            }
            const printWindow = window.open('', '_blank');
            printWindow.document.write(`
                    <!DOCTYPE html>
                    <html>
                    <head>
                        <title>พิมพ์ใบสอนแทน</title>
                        <link href="https://fonts.googleapis.com/css2?family=Sarabun:wght@400;600;700&display=swap" rel="stylesheet" id="sarabun-font">
                        <style>
                            * { box-sizing: border-box; }
                            body {
                                font-family: 'Sarabun', 'TH SarabunPSK', Arial, sans-serif !important;
                                font-size: 11pt;
                                color: #000;
                                margin: 0;
                                padding: 20px 24px;
                                background: #fff;
                            }
                            .doc-header {
                                text-align: center;
                                margin-bottom: 12px;
                            }
                            .sub-table {
                                width: 100%;
                                border-collapse: collapse;
                                table-layout: fixed;
                            }
                            .sub-table th,
                            .sub-table td {
                                border: 1px solid #000;
                                padding: 5px 6px;
                                font-size: 10.5pt;
                                line-height: 1.3;
                                vertical-align: middle;
                                word-wrap: break-word;
                                overflow-wrap: break-word;
                            }
                            .sub-table th {
                                background-color: #f0f0f0 !important;
                                -webkit-print-color-adjust: exact;
                                print-color-adjust: exact;
                                font-weight: 700;
                                text-align: center;
                                font-size: 11pt;
                                white-space: nowrap;
                            }
                            .sub-table td.tc {
                                text-align: center;
                                white-space: nowrap;
                            }
                            .doc-signatures {
                                margin-top: 26px;
                                text-align: center;
                                font-size: 13pt;
                                line-height: 1.6;
                            }
                            .sig-item {
                                padding: 14px 0;
                                break-inside: avoid;
                                page-break-inside: avoid;
                            }
                            @media print {
                                @page { size: A4 portrait; margin: 10mm 12mm; }
                                body { padding: 0 !important; margin: 0 !important; }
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

            let printed = false;
            const doPrint = () => {
                if (!printed) {
                    printed = true;
                    setTimeout(() => printWindow.print(), 200);
                }
            };

            const fontLink = printWindow.document.getElementById('sarabun-font');
            if (fontLink) {
                fontLink.onload = doPrint;
                setTimeout(doPrint, 2500); // Fallback ในกรณีที่โหลดนานเกินไป
            } else {
                doPrint();
            }
        };

        if (schoolLogoId) {
            showLoading('กำลังโหลดพรีวิว...');
            google.script.run
                .withSuccessHandler(res => {
                    hideLoading();
                    renderHtml(res.status === 'success' ? res.base64 : '');
                })
                .withFailureHandler(err => {
                    hideLoading();
                    renderHtml('');
                })
                .getLogoBase64(schoolLogoId);
        } else {
            renderHtml('');
        }
    }

    function printLeaveForm(timestamp) {
        showLoading('กำลังโหลดพรีวิวใบลา...');
        google.script.run
            .withSuccessHandler(res => {
                hideLoading();
                if (res.status === 'success') {
                    const printWindow = window.open('', '_blank');
                    printWindow.document.write(res.html);
                    printWindow.document.close();
                    printWindow.focus();
                } else {
                    Swal.fire('ข้อผิดพลาด', res.message, 'error');
                }
            })
            .withFailureHandler(err => {
                hideLoading();
                Swal.fire('ข้อผิดพลาด', 'ไม่สามารถเชื่อมต่อกับเซิร์ฟเวอร์ได้: ' + err, 'error');
            })
            .getLeaveFormHtmlForPrint(timestamp);
    }


    function populateSettingsForm() {
        const getSetting = (key) => appData.settings?.find(s => s.key === key)?.value || '';
        $('#setting-allow-schedule-edit').prop('checked', getSetting('allowScheduleEdit') !== 'false');
        $('#setting-school-name').val(getSetting('schoolName'));
        $('#setting-department-name').val(getSetting('departmentName'));
        $('#setting-academic-head-name').val(getSetting('academicHeadName'));
        $('#setting-personnel-head-name').val(getSetting('personnelHeadName'));
        $('#setting-deputy-director-name').val(getSetting('deputyDirectorName'));
        $('#setting-director-name').val(getSetting('directorName'));
    }

    function initializeFinder() {
        $('.finder-tab').on('click', function () {
            $('.finder-tab').removeClass('border-sky-500 text-sky-500').addClass('border-transparent text-navy-muted');
            $(this).removeClass('border-transparent text-navy-muted').addClass('border-sky-500 text-sky-500');
            $('.finder-content-pane').addClass('hidden');
            if (this.id === 'find-student-tab') {
                $('#finder-student-content').removeClass('hidden');
            } else {
                $('#finder-room-content').removeClass('hidden');
            }
        });
        $('#find-student-tab').click();

        const dayOptions = Object.entries(dayMap).map(([key, value]) => `<option value="${key}">${value}</option>`).join('');
        $('#finder-student-day, #finder-room-day').html(dayOptions);

        const classroomOptions = '<option value="">-- เลือกห้องเรียน --</option>' + appData.classrooms.map(c => `<option value="${c.id}">${c.name}</option>`).join('');
        $('#finder-student-classroom').html(classroomOptions);

        const maxStudentPeriods = 6;
        const periodOptions = '<option value="">-- เลือกคาบ --</option>' + Array.from({ length: maxStudentPeriods }, (_, i) => i + 1).map(p => `<option value="${p}">คาบที่ ${p}</option>`).join('');
        $('#finder-room-period').html(periodOptions);

        $('#finder-student-classroom, #finder-student-day').on('change', findStudentFreePeriods);
        $('#finder-room-day, #finder-room-period').on('change', findEmptyRooms);
    }

    function findStudentFreePeriods() {
        const classroomId = $('#finder-student-classroom').val();
        const day = $('#finder-student-day').val();
        const $resultsContainer = $('#finder-student-results').empty();

        if (!classroomId || !day) return;

        const taughtPeriods = new Set(
            (appData.schedules || [])
                .filter(s => s.classroomId === classroomId && String(s.day).toUpperCase() === String(day).toUpperCase())
                .map(s => Number(s.period))
        );

        const maxStudentPeriods = 6;
        const freePeriods = [];
        for (let i = 1; i <= maxStudentPeriods; i++) {
            if (!taughtPeriods.has(i)) {
                freePeriods.push(i);
            }
        }

        if (freePeriods.length === 0) {
            $resultsContainer.html('<p class="text-center text-navy-muted p-4">ไม่มีคาบว่างในวันที่เลือก (เรียนครบทั้ง 6 คาบ)</p>');
        } else {
            const roomObj = (appData.classrooms || []).find(c => c.id === classroomId);
            const classroomName = roomObj ? escapeHtml(roomObj.name) : '-';
            let resultsHtml = `<h3 class="text-lg font-semibold text-navy-light mb-3">คาบว่างสำหรับห้อง ${classroomName} วัน${escapeHtml(dayMap[day] || day)}</h3>`;
            resultsHtml += '<div class="flex flex-wrap gap-3">';
            freePeriods.forEach(p => {
                resultsHtml += `<span class="finder-free-pill"><i class="fa-regular fa-clock"></i>คาบที่ ${p}</span>`;
            });
            resultsHtml += '</div>';
            $resultsContainer.html(resultsHtml);
        }
    }

    function findEmptyRooms() {
        const day = $('#finder-room-day').val();
        const period = $('#finder-room-period').val();
        const $resultsContainer = $('#finder-room-results').empty();

        if (!day || !period) return;

        const occupiedRoomIds = new Set(
            appData.schedules
                .filter(s => s.day === day && s.period == period)
                .map(s => s.classroomId)
        );

        const emptyRooms = appData.classrooms.filter(c => !occupiedRoomIds.has(c.id));

        if (emptyRooms.length === 0) {
            $resultsContainer.html('<p class="text-center text-navy-muted p-4">ไม่มีห้องว่างในวันและคาบที่เลือก</p>');
        } else {
            let resultsHtml = `<h3 class="text-lg font-semibold text-navy-light mb-3">ห้องว่างในวัน${dayMap[day]} คาบที่ ${period}</h3>`;
            resultsHtml += '<div class="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3">';
            emptyRooms.forEach(room => {
                resultsHtml += `<div class="bg-navy-main p-3 rounded-lg text-center"><i class="fa-solid fa-door-open text-sky-400 mb-2"></i><p class="text-sm font-medium text-navy-light">${room.name}</p></div>`;
            });
            resultsHtml += '</div>';
            $resultsContainer.html(resultsHtml);
        }
    }
    function formatDateThai(dateString) {
        if (!dateString || typeof dateString !== 'string' || !dateString.includes('-')) return 'N/A';
        const parts = dateString.split('-'); // e.g., "2025-08-11"
        const year = parseInt(parts[0]) + 543;
        const month = parseInt(parts[1]);
        const day = parts[2];
        const thaiMonths = ["", "ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];

        return `${day} ${thaiMonths[month]} ${year}`;
    }
    // --- NEW: Print Form Functions ---
    function initializePrintForm() {
        $('#print-form-date').val(''); // Start with no date selected

        const $teacherSelect = $('#print-form-teacher');
        if ($teacherSelect.hasClass("select2-hidden-accessible")) {
            $teacherSelect.select2('destroy');
        }
        $teacherSelect.select2({
            width: '100%',
            placeholder: "เลือกครู"
        });

        $('#print-form-date').off('change').on('change', () => {
            populatePrintFormTeacherSelect($('#print-form-date').val());
        });

        $teacherSelect.off('change').on('change', displayPrintableSubstitutions);

        // Initial population for all dates
        populatePrintFormTeacherSelect(null);
    }

    function populatePrintFormTeacherSelect(date) {
        const $teacherSelect = $('#print-form-teacher');
        $teacherSelect.empty();
        $('#print-form-details').addClass('hidden');
        $('#print-form-no-data').addClass('hidden');

        let relevantSubs = date ? appData.substitutions.filter(s => s.date === date) : appData.substitutions;

        const absentTeacherIds = [...new Set(relevantSubs.map(s => s.absentTeacherId))];

        if (absentTeacherIds.length === 0) {
            $teacherSelect.append(`<option value="">ไม่มีครูขาดสอน${date ? 'ในวันที่เลือก' : ''}</option>`);
            $teacherSelect.prop('disabled', true);
        } else {
            $teacherSelect.prop('disabled', false);
            $teacherSelect.append('<option value="all">-- ครูทั้งหมด --</option>');
            absentTeacherIds.forEach(teacherId => {
                const teacher = appData.teachers.find(t => t.id === teacherId);
                if (teacher) {
                    $teacherSelect.append(`<option value="${teacher.id}">${teacher.name}</option>`);
                }
            });
        }
        $teacherSelect.val('all').trigger('change');
    }

    function displayPrintableSubstitutions() {
        const date = $('#print-form-date').val();
        const teacherId = $('#print-form-teacher').val();
        const $detailsDiv = $('#print-form-details');
        const $noDataDiv = $('#print-form-no-data');
        const $pdfButton = $('#print-doc-btn');
        const $pdfSwapButton = $('#print-swap-doc-btn');

        if (!teacherId) {
            $detailsDiv.addClass('hidden');
            $noDataDiv.addClass('hidden');
            $pdfButton.addClass('hidden');
            $pdfSwapButton.addClass('hidden');
            return;
        }

        let subs = [...appData.substitutions];

        if (date) {
            subs = subs.filter(s => s.date === date);
        }

        if (teacherId && teacherId !== 'all') {
            subs = subs.filter(s => s.absentTeacherId === teacherId);
        }

        if (subs.length === 0) {
            $detailsDiv.addClass('hidden');
            $pdfButton.addClass('hidden');
            $pdfSwapButton.addClass('hidden');
            $noDataDiv.removeClass('hidden');
            return;
        }

        $noDataDiv.addClass('hidden');
        $detailsDiv.removeClass('hidden');
        $pdfButton.removeClass('hidden');
        $pdfSwapButton.removeClass('hidden');

        const showDateColumn = !date;

        let table = `<table class="min-w-full text-sm"><thead class="table-header text-navy-muted uppercase"><tr>
                <th class="py-3 px-2 text-center w-12"><input type="checkbox" id="print-select-all" checked></th>`;

        if (showDateColumn) {
            table += `<th class="py-3 px-4 text-left">วันที่</th>`;
        }

        table += `
                <th class="py-3 px-4 text-center">คาบ</th>
                <th class="py-3 px-4 text-left">วิชา</th>
                <th class="py-3 px-4 text-left">ห้อง</th>
                <th class="py-3 px-4 text-left">ครูที่สอนแทน</th>
            </tr></thead><tbody class="text-navy-light">`;

        subs.sort((a, b) => new Date(b.date) - new Date(a.date) || a.period - b.period).forEach(s => {
            const subTeacher = appData.teachers.find(t => t.id === s.substituteTeacherId)?.name || 'N/A';
            const subject = appData.subjects.find(sub => sub.id === s.subjectId)?.name || 'N/A';
            const classroom = appData.classrooms.find(c => c.id === s.classroomId)?.name || 'N/A';

            table += `<tr class="table-row-hover">
                    <td class="py-3 px-2 text-center"><input type="checkbox" class="print-select-item" value="${s.id}" checked></td>`;

            if (showDateColumn) {
                const displayDate = formatDateThai(s.date);
                table += `<td class="py-3 px-4">${displayDate}</td>`;
            }

            table += `
                    <td class="py-3 px-4 text-center">${s.period}</td>
                    <td class="py-3 px-4">${subject}</td>
                    <td class="py-3 px-4">${classroom}</td>
                    <td class="py-3 px-4">${subTeacher}</td>
                </tr>`;
        });
        table += '</tbody></table>';

        $('#print-form-table-container').html(table);

        $('#print-select-all').off('change').on('change', function () {
            $('.print-select-item').prop('checked', $(this).prop('checked'));
        });

        $pdfButton.off('click').on('click', () => {
            const selectedIds = $('.print-select-item:checked').map(function () {
                return $(this).val();
            }).get();

            if (selectedIds.length === 0) {
                Swal.fire('ไม่ได้เลือกรายการ', 'กรุณาเลือกอย่างน้อย 1 รายการเพื่อพิมพ์', 'warning');
                return;
            }
            printDocument(selectedIds);
        });

        $pdfSwapButton.off('click').on('click', () => {
            const selectedIds = $('.print-select-item:checked').map(function () {
                return $(this).val();
            }).get();

            if (selectedIds.length === 0) {
                Swal.fire('ไม่ได้เลือกรายการ', 'กรุณาเลือกอย่างน้อย 1 รายการเพื่อพิมพ์', 'warning');
                return;
            }
            
            showLoading('กำลังโหลดพรีวิวใบแลกคาบ...');
            google.script.run
                .withSuccessHandler(res => {
                    hideLoading();
                    if (res.status === 'success') {
                        const printWindow = window.open('', '_blank');
                        printWindow.document.write(res.html);
                        printWindow.document.close();
                        printWindow.focus();
                    } else {
                        Swal.fire('ข้อผิดพลาด', res.message, 'error');
                    }
                })
                .withFailureHandler(err => {
                    hideLoading();
                    Swal.fire('ข้อผิดพลาด', 'ไม่สามารถเชื่อมต่อกับเซิร์ฟเวอร์ได้: ' + err, 'error');
                })
                .getSwapReportHtmlForPrint(selectedIds);
        });
    }

    // --- DOCUMENT READY & EVENT LISTENERS ---
