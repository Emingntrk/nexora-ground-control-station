(function() {
            // Canvas bağlamları ve saha sabitleri
            const simCanvas = document.getElementById('simCanvas');
            const ctx = simCanvas.getContext('2d');
            const camCanvas = document.getElementById('camCanvas');
            const camCtx = camCanvas.getContext('2d');

            const FIELD_W = 1000;
            const FIELD_H = 700;
            const HOME_BASE = { x: 110, y: 580, r: 42 };

            // Renk tespiti hedef bölgeleri
            const TARGETS = {
                kirmizi: { x: 460, y: 170, r: 32, label: 'KIRMIZI HEDEF', color: '#ef4444' },
                mavi:    { x: 840, y: 420, r: 32, label: 'MAVİ HEDEF',    color: '#3b82f6' }
            };

            // Saha üzerindeki 6 QR görev noktası
            const qrPoints = [
                { id: 'QR1', x: 240, y: 420, lastScanned: -999, json: { gorev: 1, formasyon: 'V-FORM', hedef: null, irtifa: 12 } },
                { id: 'QR2', x: 350, y: 210, lastScanned: -999, json: { gorev: 2, formasyon: 'V-FORM', hedef: 'kirmizi', irtifa: 12 } },
                { id: 'QR3', x: 590, y: 200, lastScanned: -999, json: { gorev: 3, formasyon: 'ELMAS', hedef: null, irtifa: 15 } },
                { id: 'QR4', x: 750, y: 260, lastScanned: -999, json: { gorev: 4, formasyon: 'ELMAS', hedef: 'mavi', irtifa: 14 } },
                { id: 'QR5', x: 640, y: 500, lastScanned: -999, json: { gorev: 5, formasyon: 'CIZGI', hedef: null, irtifa: 12 } },
                { id: 'QR6', x: 380, y: 550, lastScanned: -999, json: { gorev: 6, formasyon: 'UCGEN', hedef: null, irtifa: 10 } }
            ];

            // Rüzgar ve çevre durumu
            const wind = { speed: 3.5, dirDeg: 45 };
            const windParticles = Array.from({ length: 28 }, () => ({
                x: Math.random() * FIELD_W,
                y: Math.random() * FIELD_H,
                len: 18 + Math.random() * 22
            }));

            // Simülasyon durum değişkenleri
            let drones = [];
            let missions = [];
            let selectedDroneId = 1;
            let isRunning = false;
            let simSpeed = 1.0;
            let simTime = 0;
            let flightPhase = 'DISARM'; // DISARM, ARMING, TAKEOFF, MISSION, LANDING, COMPLETED
            let armingTimer = 0;
            let currentFormation = 'V-FORM';
            let currentMissionIdx = 0;
            let activeColorTarget = null;
            let colorTargetTimer = 0;
            let qrHoldTimer = 0;
            let activeLogFilter = 'ALL';
            let allLogs = [];
            let editingQrId = null;
            let lastCamFrame = 0;

            // OpenCV kamera ve merkezleme verisi
            const camState = { detected: false, qrId: null, dxPx: 0, dyPx: 0, centered: false };

            // Görev listesini başlangıç durumuna getirir
            function initMissions() {
                missions = [
                    { id: 0, title: 'H Pisti Arming & Kalkış (10m)', type: 'TAKEOFF', targetX: HOME_BASE.x, targetY: HOME_BASE.y - 55, status: 'BEKLIYOR' },
                    { id: 1, title: 'QR1: V-Formasyonu Geçişi', type: 'QR', qrId: 'QR1', status: 'BEKLIYOR' },
                    { id: 2, title: 'QR2: Kırmızı Hedef Doğrulama', type: 'QR', qrId: 'QR2', status: 'BEKLIYOR' },
                    { id: 3, title: 'QR3: Elmas Formasyonu (15m)', type: 'QR', qrId: 'QR3', status: 'BEKLIYOR' },
                    { id: 4, title: 'QR4: Mavi Hedef Doğrulama', type: 'QR', qrId: 'QR4', status: 'BEKLIYOR' },
                    { id: 5, title: 'QR5: Çizgi Formasyonu', type: 'QR', qrId: 'QR5', status: 'BEKLIYOR' },
                    { id: 6, title: 'QR6: Üçgen Formasyonu', type: 'QR', qrId: 'QR6', status: 'BEKLIYOR' },
                    { id: 7, title: 'H Pisti Otonom İniş (RTL)', type: 'LAND', targetX: HOME_BASE.x, targetY: HOME_BASE.y, status: 'BEKLIYOR' }
                ];
            }

            // 4 adet F450 Quadcopter başlangıç parametreleri
            function initDrones() {
                drones = [
                    { id: 1, name: 'UAV-1', role: 'LIDER',   x: HOME_BASE.x,      y: HOME_BASE.y,      vx: 0, vy: 0, ax: 0, ay: 0, alt: 0, targetAlt: 10, cellV: 4.18, batTemp: 28.0, rpiTemp: 48.2, rpm: [0,0,0,0], heading: -Math.PI/2, trail: [], rtl: false },
                    { id: 2, name: 'UAV-2', role: 'TAKIPCI', x: HOME_BASE.x - 36, y: HOME_BASE.y + 28, vx: 0, vy: 0, ax: 0, ay: 0, alt: 0, targetAlt: 10, cellV: 4.16, batTemp: 27.8, rpiTemp: 47.5, rpm: [0,0,0,0], heading: -Math.PI/2, trail: [], rtl: false },
                    { id: 3, name: 'UAV-3', role: 'TAKIPCI', x: HOME_BASE.x + 36, y: HOME_BASE.y + 28, vx: 0, vy: 0, ax: 0, ay: 0, alt: 0, targetAlt: 10, cellV: 4.17, batTemp: 27.9, rpiTemp: 47.8, rpm: [0,0,0,0], heading: -Math.PI/2, trail: [], rtl: false },
                    { id: 4, name: 'UAV-4', role: 'TAKIPCI', x: HOME_BASE.x,      y: HOME_BASE.y + 42, vx: 0, vy: 0, ax: 0, ay: 0, alt: 0, targetAlt: 10, cellV: 4.15, batTemp: 27.6, rpiTemp: 47.2, rpm: [0,0,0,0], heading: -Math.PI/2, trail: [], rtl: false }
                ];
            }

            // Derece cinsinden rüzgar yönünü pusula kısaltmasına çevirir
            function getCompassName(deg) {
                const dirs = ['K', 'KD', 'D', 'GD', 'G', 'GB', 'B', 'KB'];
                return dirs[Math.round(((deg % 360) / 45)) % 8];
            }

            // Sistem günlüğüne zaman damgalı kayıt ekler
            function addLog(category, message) {
                const ts = new Date().toTimeString().split(' ')[0];
                allLogs.push({ ts, category, message });
                if (allLogs.length > 120) allLogs.shift();
                renderLogs();
            }

            // Log terminalini aktif filtreye göre günceller
            function renderLogs() {
                const container = document.getElementById('terminal-logs');
                const list = activeLogFilter === 'ALL' ? allLogs : allLogs.filter(l => l.category === activeLogFilter);
                const colors = { ROS2: 'text-cyan-400', OPENCV: 'text-emerald-400', MAVLINK: 'text-amber-400', BULLY: 'text-rose-400' };
                container.innerHTML = list.map(l => `
                    <div class="leading-tight">
                        <span class="text-slate-500">[${l.ts}]</span>
                        <span class="font-bold ${colors[l.category] || 'text-slate-300'}">[${l.category}]</span>
                        <span class="text-slate-200">${l.message}</span>
                    </div>
                `).join('');
                container.scrollTop = container.scrollHeight;
            }

            // Görev listesi arayüzünü günceller
            function renderMissions() {
                const list = document.getElementById('mission-list');
                const done = missions.filter(m => m.status === 'TAMAMLANDI').length;
                document.getElementById('mission-progress-text').textContent = `${done} / ${missions.length}`;
                list.innerHTML = missions.map((m, i) => {
                    let badge = 'bg-slate-800 text-slate-400 border-slate-700';
                    let row = 'border-gcs-border bg-gcs-card/60';
                    if (m.status === 'AKTIF') {
                        badge = 'bg-cyan-500/20 text-cyan-300 border-cyan-500/50';
                        row = 'border-cyan-500/60 bg-cyan-950/30';
                    } else if (m.status === 'TAMAMLANDI') {
                        badge = 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40';
                        row = 'border-emerald-500/30 bg-emerald-950/20';
                    }
                    return `
                        <div class="flex items-center justify-between px-2 py-1.5 rounded-lg border ${row} text-[11px]">
                            <span class="truncate pr-2 ${m.status === 'TAMAMLANDI' ? 'text-slate-400 line-through' : 'text-slate-200'}">${i + 1}. ${m.title}</span>
                            <span class="shrink-0 px-1.5 py-0.5 rounded text-[9px] font-mono border ${badge}">${m.status}</span>
                        </div>
                    `;
                }).join('');
            }

            // Sol paneldeki sürü seçim kartlarını ve seçili İHA donanım/RPM panelini günceller
            function renderTelemetry() {
                const container = document.getElementById('drone-list-container');
                container.innerHTML = drones.map(d => {
                    const isSel = d.id === selectedDroneId;
                    const pct = Math.max(0, Math.min(100, Math.round(((d.cellV - 3.3) / (4.2 - 3.3)) * 100)));
                    const roleClass = d.role === 'LIDER' ? 'bg-amber-500/20 text-amber-300 border-amber-500/50'
                        : (d.role === 'RTL' ? 'bg-rose-500/20 text-rose-300 border-rose-500/50' : 'bg-cyan-500/20 text-cyan-300 border-cyan-500/40');

                    return `
                        <div data-uav="${d.id}" class="uav-card cursor-pointer bg-gcs-card border ${isSel ? 'border-cyan-400 ring-1 ring-cyan-400/40' : 'border-gcs-border hover:border-slate-600'} rounded-lg p-2 transition">
                            <div class="flex items-center justify-between mb-1">
                                <div class="flex items-center gap-1.5">
                                    <span class="font-mono font-bold text-xs text-white">${d.name}</span>
                                    <span class="text-[9px] font-mono px-1.5 py-0.5 rounded border ${roleClass}">${d.role}</span>
                                </div>
                                <span class="font-mono text-[11px] font-semibold ${d.cellV < 3.55 ? 'text-rose-400' : 'text-emerald-400'}">${(d.cellV * 4).toFixed(2)}V (${pct}%)</span>
                            </div>
                            <div class="grid grid-cols-3 gap-1 text-[10px] font-mono text-slate-400">
                                <div>İrt: <span class="text-slate-200">${d.alt.toFixed(1)}m</span></div>
                                <div>RPi: <span class="text-amber-300">${d.rpiTemp.toFixed(1)}°C</span></div>
                                <div class="text-right">Bat: <span class="text-cyan-300">${d.batTemp.toFixed(1)}°C</span></div>
                            </div>
                        </div>
                    `;
                }).join('');

                // Seçili İHA detay panelini doldur
                const sel = drones.find(d => d.id === selectedDroneId) || drones[0];
                const pct = Math.max(0, Math.min(100, Math.round(((sel.cellV - 3.3) / (4.2 - 3.3)) * 100)));
                document.getElementById('selected-uav-badge').textContent = `${sel.name} (${sel.role})`;
                document.getElementById('selected-uav-phase').textContent = `FAZ: ${sel.rtl ? 'RTL' : flightPhase}`;
                document.getElementById('hw-bat-pct').textContent = `${pct}%`;
                document.getElementById('hw-bat-pct').className = `text-sm font-bold ${sel.cellV < 3.55 ? 'text-rose-400' : 'text-emerald-400'}`;
                document.getElementById('hw-bat-volt').textContent = `${(sel.cellV * 4).toFixed(2)}V (${sel.cellV.toFixed(2)}V/h)`;
                document.getElementById('hw-bat-temp').textContent = `${sel.batTemp.toFixed(1)}°C`;
                document.getElementById('hw-rpi-temp').textContent = `${sel.rpiTemp.toFixed(1)}°C`;
                document.getElementById('hw-rpi-load').textContent = (sel.role === 'LIDER' && camState.detected) ? 'OpenCV Aktif' : 'CPU Normal';

                // M1-M4 motor RPM göstergeleri (max 7500 RPM ölçeği)
                for (let i = 0; i < 4; i++) {
                    const val = Math.round(sel.rpm[i]);
                    document.getElementById(`rpm-m${i + 1}`).textContent = `${val} RPM`;
                    document.getElementById(`bar-m${i + 1}`).style.width = `${Math.min(100, (val / 7500) * 100)}%`;
                }
            }

            // Formasyon butonlarının aktif görünümünü günceller
            function updateFormationButtons() {
                document.getElementById('hdr-formation').textContent = currentFormation;
                document.querySelectorAll('.form-btn').forEach(btn => {
                    btn.className = btn.dataset.form === currentFormation
                        ? 'form-btn py-1.5 rounded-md border border-cyan-500/50 bg-cyan-500/20 text-cyan-300 font-semibold'
                        : 'form-btn py-1.5 rounded-md border border-gcs-border bg-gcs-card text-slate-300 hover:border-cyan-500/40';
                });
            }

            // Seçili formasyona göre takipçi İHA ofsetlerini döndürür
            function getFormationOffsets(formation, count) {
                const map = {
                    'V-FORM': [{ dx: -52, dy: 45 }, { dx: 52, dy: 45 }, { dx: 0, dy: 82 }],
                    'CIZGI':  [{ dx: -58, dy: 0 },  { dx: 58, dy: 0 },  { dx: 116, dy: 0 }],
                    'ELMAS':  [{ dx: -52, dy: 48 }, { dx: 52, dy: 48 }, { dx: 0, dy: 96 }],
                    'UCGEN':  [{ dx: -48, dy: 58 }, { dx: 48, dy: 58 }, { dx: 0, dy: 110 }]
                };
                return (map[formation] || map['V-FORM']).slice(0, count);
            }

            // Okunan veya enjekte edilen QR JSON verisini sürüde aktif eder
            function activateQRJson(jsonObj, sourceLabel) {
                document.getElementById('active-qr-json').textContent = JSON.stringify(jsonObj, null, 2);
                addLog('OPENCV', `${sourceLabel} JSON çözümlendi ve göreve uygulandı.`);

                if (jsonObj.formasyon) {
                    const f = jsonObj.formasyon.toUpperCase();
                    if (['V-FORM', 'CIZGI', 'ELMAS', 'UCGEN'].includes(f)) {
                        currentFormation = f;
                        updateFormationButtons();
                        addLog('ROS2', `/swarm/formation -> ${currentFormation}`);
                    }
                }
                if (typeof jsonObj.irtifa === 'number') {
                    drones.filter(d => !d.rtl).forEach(d => d.targetAlt = jsonObj.irtifa);
                    addLog('MAVLINK', `Hedef irtifa güncellendi: ${jsonObj.irtifa}m`);
                }
                if (jsonObj.hedef && TARGETS[jsonObj.hedef.toLowerCase()]) {
                    activeColorTarget = jsonObj.hedef.toLowerCase();
                    colorTargetTimer = 3.5;
                    addLog('OPENCV', `Renk hedefi aktif: ${activeColorTarget.toUpperCase()} bölgesine yöneliniyor.`);
                }
            }

            // Bully algoritması ile dinamik lider seçimi ve arızalı liderin RTL geçişi
            function triggerLeaderFailure() {
                const leader = drones.find(d => d.role === 'LIDER');
                if (!leader) return;
                const candidates = drones.filter(d => d.role === 'TAKIPCI' && !d.rtl);
                if (candidates.length === 0) {
                    addLog('BULLY', 'Yedek İHA bulunamadı, tüm sürü RTL moduna geçiyor.');
                    return;
                }

                leader.cellV = 3.42;
                leader.role = 'RTL';
                leader.rtl = true;
                addLog('MAVLINK', `${leader.name} kritik pil (3.42V/hücre). RTL başlatıldı.`);
                addLog('BULLY', `ELECTION mesajı yayınlandı -> En yüksek bataryalı İHA seçiliyor.`);

                candidates.sort((a, b) => b.cellV - a.cellV);
                const newLeader = candidates[0];
                newLeader.role = 'LIDER';
                selectedDroneId = newLeader.id;

                addLog('BULLY', `Yeni COORDINATOR (LİDER): ${newLeader.name} (${(newLeader.cellV * 4).toFixed(2)}V).`);
                renderTelemetry();
            }

            // F450 motor RPM ve rüzgar dengeleme hesabı (M1:Ön-Sağ, M2:Ark-Sol, M3:Ön-Sol, M4:Ark-Sağ)
            function updateMotorRPM(d, windFx, windFy, climbRate) {
                if (flightPhase === 'DISARM' && d.alt <= 0.1) {
                    d.rpm = [0, 0, 0, 0];
                    return;
                }
                if (flightPhase === 'ARMING') {
                    const idle = 1780 + Math.sin(simTime * 12 + d.id) * 35;
                    d.rpm = [idle, idle + 15, idle - 10, idle + 5];
                    return;
                }

                // Hover temel RPM + dikey tırmanma/alçalma katkısı
                let base = 4920 + climbRate * 420;
                if (d.alt < 0.2 && d.targetAlt === 0) {
                    d.rpm = [0, 0, 0, 0];
                    return;
                }

                // İleri/yana ivmelenme ve rüzgara karşı dengeleme torku (pitch / roll)
                const pitchCmd = (d.ay - windFy * 1.4) * 14;
                const rollCmd  = (d.ax - windFx * 1.4) * 14;
                const jitter = () => (Math.random() - 0.5) * 38;

                // X-konfigürasyon motor mikseri
                const m1 = base + pitchCmd - rollCmd + jitter(); // Ön-Sağ (CW)
                const m2 = base - pitchCmd + rollCmd + jitter(); // Arka-Sol (CW)
                const m3 = base + pitchCmd + rollCmd + jitter(); // Ön-Sol (CCW)
                const m4 = base - pitchCmd - rollCmd + jitter(); // Arka-Sağ (CCW)

                d.rpm = [m1, m2, m3, m4].map(v => Math.max(1500, Math.min(7400, v)));
            }

            // Fizik, rüzgar sapması, ısı modeli ve otonom görev döngüsü
            function updateSimulation(dt) {
                simTime += dt;

                // Rüzgar vektörü bileşenleri
                const rad = (wind.dirDeg - 90) * (Math.PI / 180);
                const windVx = Math.cos(rad) * wind.speed * 2.2;
                const windVy = Math.sin(rad) * wind.speed * 2.2;

                // Rüzgar görsel çizgilerini hareketlendir
                windParticles.forEach(p => {
                    p.x += Math.cos(rad) * (15 + wind.speed * 10) * dt;
                    p.y += Math.sin(rad) * (15 + wind.speed * 10) * dt;
                    if (p.x < 0) p.x += FIELD_W;
                    if (p.x > FIELD_W) p.x -= FIELD_W;
                    if (p.y < 0) p.y += FIELD_H;
                    if (p.y > FIELD_H) p.y -= FIELD_H;
                });

                // Arming fazı (2.0 saniye rölanti kontrolü)
                if (flightPhase === 'ARMING') {
                    armingTimer += dt;
                    drones.forEach(d => updateMotorRPM(d, 0, 0, 0));
                    if (armingTimer >= 2.0) {
                        flightPhase = 'TAKEOFF';
                        document.getElementById('hdr-status').textContent = 'KALKIŞ';
                        addLog('MAVLINK', 'Motorlar ARM edildi. 10m irtifaya otonom tırmanış başlıyor.');
                    }
                    return;
                }

                const leader = drones.find(d => d.role === 'LIDER');
                if (!leader) return;

                let targetX = leader.x;
                let targetY = leader.y;
                let activeQrObj = null;

                // Aktif hedef belirleme (Renk hedefi veya sıradaki görev)
                if (activeColorTarget) {
                    const t = TARGETS[activeColorTarget];
                    targetX = t.x;
                    targetY = t.y;
                    document.getElementById('sim-coords').textContent = `Saha: 100m x 70m | Renk Hedefi: ${t.label}`;
                    if (Math.hypot(t.x - leader.x, t.y - leader.y) < 16) {
                        colorTargetTimer -= dt;
                        if (colorTargetTimer <= 0) {
                            addLog('OPENCV', `${t.label} başarıyla doğrulandı.`);
                            activeColorTarget = null;
                        }
                    }
                } else if (currentMissionIdx < missions.length) {
                    const m = missions[currentMissionIdx];
                    if (m.status === 'BEKLIYOR') {
                        m.status = 'AKTIF';
                        renderMissions();
                        addLog('ROS2', `Görev Aktif: ${m.title}`);
                    }

                    if (m.type === 'TAKEOFF') {
                        targetX = m.targetX;
                        targetY = m.targetY;
                        document.getElementById('sim-coords').textContent = `Saha: 100m x 70m | Dikey Tırmanış (10m)`;
                        if (leader.alt >= 9.6 && Math.hypot(targetX - leader.x, targetY - leader.y) < 14) {
                            flightPhase = 'MISSION';
                            document.getElementById('hdr-status').textContent = 'OTONOM GÖREV';
                            m.status = 'TAMAMLANDI';
                            currentMissionIdx++;
                            renderMissions();
                        }
                    } else if (m.type === 'QR') {
                        activeQrObj = qrPoints.find(q => q.id === m.qrId);
                        targetX = activeQrObj.x;
                        targetY = activeQrObj.y;
                        document.getElementById('sim-coords').textContent = `Saha: 100m x 70m | Hedef: ${activeQrObj.id}`;
                    } else if (m.type === 'LAND') {
                        flightPhase = 'LANDING';
                        targetX = m.targetX;
                        targetY = m.targetY;
                        document.getElementById('sim-coords').textContent = `Saha: 100m x 70m | H Pisti İniş`;
                        if (Math.hypot(targetX - leader.x, targetY - leader.y) < 10) {
                            drones.filter(d => !d.rtl).forEach(d => d.targetAlt = 0);
                            if (leader.alt <= 0.15) {
                                m.status = 'TAMAMLANDI';
                                currentMissionIdx++;
                                renderMissions();
                                flightPhase = 'COMPLETED';
                                isRunning = false;
                                document.getElementById('hdr-status').textContent = 'TAMAMLANDI';
                                addLog('MAVLINK', 'İniş tamamlandı, motorlar DISARM edildi.');
                            }
                        }
                    }
                }

                // OpenCV QR görsel merkezleme ve 3.8 saniyelik okuma/doğrulama süreci
                camState.detected = false;
                camState.centered = false;
                camState.qrId = null;

                if (activeQrObj) {
                    const dx = activeQrObj.x - leader.x;
                    const dy = activeQrObj.y - leader.y;
                    const dist = Math.hypot(dx, dy);

                    if (dist < 85) {
                        camState.detected = true;
                        camState.qrId = activeQrObj.id;
                        camState.dxPx = dx * 1.6;
                        camState.dyPx = dy * 1.6;

                        if (Math.hypot(camState.dxPx, camState.dyPx) <= 15) {
                            camState.centered = true;
                            qrHoldTimer += dt;
                            if (qrHoldTimer >= 3.8) {
                                qrHoldTimer = 0;
                                activeQrObj.lastScanned = simTime;
                                activateQRJson(activeQrObj.json, activeQrObj.id);
                                if (currentMissionIdx < missions.length && missions[currentMissionIdx].qrId === activeQrObj.id) {
                                    missions[currentMissionIdx].status = 'TAMAMLANDI';
                                    currentMissionIdx++;
                                    renderMissions();
                                }
                            }
                        } else {
                            qrHoldTimer = Math.max(0, qrHoldTimer - dt * 0.5);
                        }
                    } else {
                        qrHoldTimer = 0;
                    }
                } else {
                    qrHoldTimer = 0;
                }

                document.getElementById('qr-lock-progress').style.width = `${Math.min(100, (qrHoldTimer / 3.8) * 100)}%`;

                // Takipçi ofsetleri ve her İHA için fizik güncellemesi
                const followers = drones.filter(d => d.role === 'TAKIPCI' && !d.rtl);
                const offsets = getFormationOffsets(currentFormation, followers.length);

                drones.forEach(d => {
                    // Dikey irtifa kontrolü (gerçekçi tırmanış: 1.8 m/s)
                    if (d.rtl && Math.hypot(HOME_BASE.x - d.x, HOME_BASE.y - d.y) < 12) d.targetAlt = 0;
                    const altDiff = d.targetAlt - d.alt;
                    const climbRate = Math.sign(altDiff) * Math.min(Math.abs(altDiff), 1.8);
                    d.alt = Math.max(0, d.alt + climbRate * dt);

                    // Kalkışta 3m'ye ulaşmadan yatay hareket başlamaz
                    let tx = d.x, ty = d.y;
                    let maxSpeed = 38; // Gerçekçi yavaş F450 seyir hızı

                    if (d.alt > 2.5) {
                        if (d.rtl) {
                            tx = HOME_BASE.x; ty = HOME_BASE.y; maxSpeed = 42;
                        } else if (d.role === 'LIDER') {
                            tx = targetX; ty = targetY;
                            if (camState.detected) maxSpeed = 16; // QR üzerinde hassas yaklaşma
                        } else {
                            const off = offsets[followers.indexOf(d)] || { dx: 0, dy: 50 };
                            tx = leader.x + off.dx;
                            ty = leader.y + off.dy;
                            maxSpeed = 45;
                        }
                    }

                    // Hedefe çekim ve çarpışma önleme vektörleri
                    const dx = tx - d.x;
                    const dy = ty - d.y;
                    const dist = Math.hypot(dx, dy);
                    let desiredVx = 0, desiredVy = 0;
                    if (dist > 1.5) {
                        const spd = Math.min(maxSpeed, dist * 1.15);
                        desiredVx = (dx / dist) * spd;
                        desiredVy = (dy / dist) * spd;
                    }

                    // Çarpışma önleme (Separation)
                    let sepX = 0, sepY = 0;
                    drones.forEach(other => {
                        if (other.id === d.id) return;
                        const ox = d.x - other.x, oy = d.y - other.y;
                        const od = Math.hypot(ox, oy);
                        if (od > 0.1 && od < 42) {
                            const push = ((42 - od) / 42) * 75;
                            sepX += (ox / od) * push;
                            sepY += (oy / od) * push;
                        }
                    });

                    // Rüzgar sapması (drift) ve uçuş kontrolcü düzeltmesi
                    const driftX = d.alt > 0.5 ? windVx * 0.22 : 0;
                    const driftY = d.alt > 0.5 ? windVy * 0.22 : 0;

                    const prevVx = d.vx, prevVy = d.vy;
                    d.vx += ((desiredVx + sepX + driftX) - d.vx) * Math.min(1, dt * 3.2);
                    d.vy += ((desiredVy + sepY + driftY) - d.vy) * Math.min(1, dt * 3.2);
                    d.ax = (d.vx - prevVx) / Math.max(dt, 0.01);
                    d.ay = (d.vy - prevVy) / Math.max(dt, 0.01);

                    d.x = Math.max(25, Math.min(FIELD_W - 25, d.x + d.vx * dt));
                    d.y = Math.max(25, Math.min(FIELD_H - 25, d.y + d.vy * dt));
                    if (Math.hypot(d.vx, d.vy) > 3) d.heading = Math.atan2(d.vy, d.vx);

                    // Batarya voltajı, batarya ısısı ve Raspberry Pi 4 ısısı modeli
                    if (d.alt > 0.2) {
                        const windLoad = 1 + (wind.speed * 0.04);
                        d.cellV = Math.max(3.35, d.cellV - dt * 0.0014 * windLoad);
                        d.batTemp = Math.min(42.5, d.batTemp + dt * 0.065 * windLoad);
                    } else {
                        d.batTemp = Math.max(28.0, d.batTemp - dt * 0.04);
                    }

                    const targetRpiTemp = (d.role === 'LIDER' && camState.detected) ? 65.5 : (d.alt > 0.2 ? 53.5 : 48.0);
                    d.rpiTemp += (targetRpiTemp - d.rpiTemp) * dt * 0.35 + (Math.random() - 0.5) * 0.04;

                    // Motor RPM hesapla
                    updateMotorRPM(d, windVx, windVy, climbRate);

                    if (simTime % 0.18 < dt) {
                        d.trail.push({ x: d.x, y: d.y });
                        if (d.trail.length > 40) d.trail.shift();
                    }
                });
            }

            // 2D taktik saha, rüzgar vektörü, QR noktaları ve İHA çizimi
            function drawField() {
                const w = simCanvas.width, h = simCanvas.height;
                const sx = w / FIELD_W, sy = h / FIELD_H;
                ctx.clearRect(0, 0, w, h);

                // Saha ızgarası
                ctx.strokeStyle = 'rgba(30, 45, 74, 0.4)';
                ctx.lineWidth = 1;
                for (let x = 0; x <= FIELD_W; x += 50) {
                    ctx.beginPath(); ctx.moveTo(x * sx, 0); ctx.lineTo(x * sx, h); ctx.stroke();
                }
                for (let y = 0; y <= FIELD_H; y += 50) {
                    ctx.beginPath(); ctx.moveTo(0, y * sy); ctx.lineTo(w, y * sy); ctx.stroke();
                }

                // Rüzgar akış çizgileri
                if (wind.speed > 0.2) {
                    const rad = (wind.dirDeg - 90) * (Math.PI / 180);
                    ctx.strokeStyle = 'rgba(56, 189, 248, 0.16)';
                    ctx.lineWidth = 1.2;
                    windParticles.forEach(p => {
                        ctx.beginPath();
                        ctx.moveTo(p.x * sx, p.y * sy);
                        ctx.lineTo((p.x + Math.cos(rad) * p.len) * sx, (p.y + Math.sin(rad) * p.len) * sy);
                        ctx.stroke();
                    });
                }

                // Sağ üst köşe dinamik rüzgar pusulası
                const cx = w - 42, cy = 42, cr = 24;
                ctx.save();
                ctx.beginPath(); ctx.arc(cx, cy, cr, 0, Math.PI * 2);
                ctx.fillStyle = 'rgba(14, 21, 37, 0.85)'; ctx.fill();
                ctx.strokeStyle = '#334155'; ctx.lineWidth = 1.5; ctx.stroke();
                const wrad = (wind.dirDeg - 90) * (Math.PI / 180);
                ctx.strokeStyle = '#38bdf8'; ctx.lineWidth = 2;
                ctx.beginPath();
                ctx.moveTo(cx - Math.cos(wrad) * 12, cy - Math.sin(wrad) * 12);
                ctx.lineTo(cx + Math.cos(wrad) * 14, cy + Math.sin(wrad) * 14);
                ctx.stroke();
                ctx.fillStyle = '#38bdf8';
                ctx.beginPath(); ctx.arc(cx + Math.cos(wrad) * 14, cy + Math.sin(wrad) * 14, 3, 0, Math.PI * 2); ctx.fill();
                ctx.fillStyle = '#94a3b8'; ctx.font = 'bold 9px "JetBrains Mono"'; ctx.textAlign = 'center';
                ctx.fillText(`${wind.speed.toFixed(1)}m/s`, cx, cy + cr + 11);
                ctx.restore();

                // H Kalkış / İniş Pisti
                const hx = HOME_BASE.x * sx, hy = HOME_BASE.y * sy, hr = HOME_BASE.r * Math.min(sx, sy);
                ctx.beginPath(); ctx.arc(hx, hy, hr, 0, Math.PI * 2);
                ctx.fillStyle = 'rgba(15, 23, 42, 0.9)'; ctx.fill();
                ctx.strokeStyle = '#f59e0b'; ctx.lineWidth = 2; ctx.stroke();
                ctx.fillStyle = '#f59e0b'; ctx.font = `bold ${Math.round(hr)}px "JetBrains Mono"`;
                ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('H', hx, hy + 1);

                // Renk hedefleri
                Object.values(TARGETS).forEach(t => {
                    const tx = t.x * sx, ty = t.y * sy, tr = t.r * Math.min(sx, sy);
                    ctx.beginPath(); ctx.arc(tx, ty, tr, 0, Math.PI * 2);
                    ctx.fillStyle = t.color + '28'; ctx.fill();
                    ctx.strokeStyle = t.color; ctx.lineWidth = 2; ctx.stroke();
                    ctx.fillStyle = '#e2e8f0'; ctx.font = 'bold 9px "JetBrains Mono"';
                    ctx.fillText(t.label, tx, ty + tr + 11);
                });

                // 6 QR noktası
                qrPoints.forEach(q => {
                    const qx = q.x * sx, qy = q.y * sy, qs = 24 * Math.min(sx, sy);
                    const done = q.lastScanned > 0;
                    ctx.fillStyle = '#f8fafc'; ctx.fillRect(qx - qs/2, qy - qs/2, qs, qs);
                    ctx.strokeStyle = done ? '#10b981' : '#06b6d4'; ctx.lineWidth = 2;
                    ctx.strokeRect(qx - qs/2, qy - qs/2, qs, qs);
                    ctx.fillStyle = '#0f172a';
                    ctx.fillRect(qx - qs/3, qy - qs/3, qs/4, qs/4);
                    ctx.fillRect(qx + qs/10, qy - qs/3, qs/4, qs/4);
                    ctx.fillRect(qx - qs/3, qy + qs/10, qs/4, qs/4);
                    ctx.fillStyle = done ? '#10b981' : '#38bdf8';
                    ctx.font = 'bold 10px "JetBrains Mono"'; ctx.fillText(q.id, qx, qy - qs/2 - 7);
                });

                // 5GHz 802.11s Wi-Fi Mesh bağlantıları
                const leader = drones.find(d => d.role === 'LIDER');
                if (leader) {
                    ctx.save();
                    ctx.setLineDash([4, 4]);
                    ctx.strokeStyle = 'rgba(6, 182, 212, 0.35)';
                    ctx.lineWidth = 1.4;
                    drones.forEach(d => {
                        if (d.id !== leader.id && !d.rtl) {
                            ctx.beginPath();
                            ctx.moveTo(leader.x * sx, leader.y * sy);
                            ctx.lineTo(d.x * sx, d.y * sy);
                            ctx.stroke();
                        }
                    });
                    ctx.restore();
                }

                // Uçuş izleri ve 4 adet F450 Quadcopter
                drones.forEach(d => {
                    if (d.trail.length > 1) {
                        ctx.beginPath();
                        d.trail.forEach((pt, i) => i === 0 ? ctx.moveTo(pt.x * sx, pt.y * sy) : ctx.lineTo(pt.x * sx, pt.y * sy));
                        ctx.strokeStyle = d.role === 'LIDER' ? 'rgba(245, 158, 11, 0.45)' : 'rgba(6, 182, 212, 0.25)';
                        ctx.lineWidth = 1.5; ctx.stroke();
                    }

                    const dx = d.x * sx, dy = d.y * sy, sc = Math.min(sx, sy);
                    ctx.save();
                    ctx.translate(dx, dy);

                    // Seçili İHA vurgusu
                    if (d.id === selectedDroneId) {
                        ctx.beginPath(); ctx.arc(0, 0, 23 * sc, 0, Math.PI * 2);
                        ctx.strokeStyle = 'rgba(56, 189, 248, 0.7)'; ctx.lineWidth = 1.5; ctx.stroke();
                    }

                    ctx.save();
                    ctx.rotate(d.heading + Math.PI / 2);
                    const arm = 11 * sc;
                    const col = d.role === 'LIDER' ? '#f59e0b' : (d.rtl ? '#f43f5e' : '#06b6d4');
                    ctx.strokeStyle = '#cbd5e1'; ctx.lineWidth = 2;
                    ctx.beginPath();
                    ctx.moveTo(-arm, -arm); ctx.lineTo(arm, arm);
                    ctx.moveTo(arm, -arm); ctx.lineTo(-arm, arm);
                    ctx.stroke();

                    [[-arm, -arm], [arm, -arm], [-arm, arm], [arm, arm]].forEach(([px, py]) => {
                        ctx.beginPath(); ctx.arc(px, py, 4.5 * sc, 0, Math.PI * 2);
                        ctx.strokeStyle = col; ctx.lineWidth = 1.2; ctx.stroke();
                    });

                    ctx.beginPath(); ctx.arc(0, 0, 5 * sc, 0, Math.PI * 2);
                    ctx.fillStyle = col; ctx.fill();
                    ctx.restore();

                    ctx.fillStyle = d.role === 'LIDER' ? '#fbbf24' : '#e2e8f0';
                    ctx.font = 'bold 10px "JetBrains Mono"'; ctx.textAlign = 'center';
                    ctx.fillText(d.name, 0, -24 * sc);
                    ctx.restore();
                });
            }

            // OpenCV alt kamera ve QR merkezleme görünümü
            function drawCameraView() {
                const w = camCanvas.width, h = camCanvas.height;
                camCtx.fillStyle = '#070c14'; camCtx.fillRect(0, 0, w, h);

                const cx = w / 2, cy = h / 2;
                camCtx.beginPath(); camCtx.arc(cx, cy, 18, 0, Math.PI * 2);
                camCtx.strokeStyle = camState.centered ? '#10b981' : 'rgba(6, 182, 212, 0.5)';
                camCtx.setLineDash([3, 3]); camCtx.stroke(); camCtx.setLineDash([]);

                camCtx.strokeStyle = 'rgba(255,255,255,0.5)';
                camCtx.beginPath();
                camCtx.moveTo(cx - 10, cy); camCtx.lineTo(cx + 10, cy);
                camCtx.moveTo(cx, cy - 10); camCtx.lineTo(cx, cy + 10);
                camCtx.stroke();

                const badge = document.getElementById('cam-status-badge');
                if (camState.detected) {
                    const qx = cx + camState.dxPx * 0.65;
                    const qy = cy + camState.dyPx * 0.65;
                    const qs = 40;
                    camCtx.fillStyle = '#f8fafc'; camCtx.fillRect(qx - qs/2, qy - qs/2, qs, qs);
                    camCtx.strokeStyle = '#10b981'; camCtx.lineWidth = 2;
                    camCtx.strokeRect(qx - qs/2 - 4, qy - qs/2 - 4, qs + 8, qs + 8);
                    camCtx.strokeStyle = '#f59e0b'; camCtx.lineWidth = 1.5;
                    camCtx.beginPath(); camCtx.moveTo(cx, cy); camCtx.lineTo(qx, qy); camCtx.stroke();

                    badge.textContent = camState.centered ? `DOĞRULANIYOR: ${camState.qrId}` : `MERKEZLENİYOR: ${camState.qrId}`;
                    document.getElementById('cam-error-px').textContent = `${camState.dxPx.toFixed(1)}, ${camState.dyPx.toFixed(1)} px`;
                    document.getElementById('cam-qr-id').textContent = camState.qrId;
                } else {
                    badge.textContent = 'TARANIYOR';
                    document.getElementById('cam-error-px').textContent = '0.0, 0.0 px';
                    document.getElementById('cam-qr-id').textContent = '-';
                }
            }

            // Canvas boyutlarını pencereye göre günceller
            function resizeCanvases() {
                const wrap = document.getElementById('canvas-wrapper');
                simCanvas.width = wrap.clientWidth;
                simCanvas.height = wrap.clientHeight;
                camCanvas.width = camCanvas.parentElement.clientWidth;
                camCanvas.height = camCanvas.parentElement.clientHeight;
                drawField();
                drawCameraView();
            }

            // Ana animasyon döngüsü
            let lastTime = performance.now();
            let uiTick = 0;
            function gameLoop(now) {
                const rawDt = Math.min(0.05, (now - lastTime) / 1000);
                lastTime = now;

                if (isRunning) {
                    updateSimulation(rawDt * simSpeed);
                    uiTick += rawDt;
                    if (uiTick > 0.15) {
                        renderTelemetry();
                        uiTick = 0;
                    }
                }

                drawField();
                if (now - lastCamFrame > 66) {
                    drawCameraView();
                    lastCamFrame = now;
                }
                requestAnimationFrame(gameLoop);
            }

            // Simülasyonu sıfırlar
            function resetSimulation() {
                isRunning = false;
                simTime = 0;
                armingTimer = 0;
                qrHoldTimer = 0;
                flightPhase = 'DISARM';
                currentMissionIdx = 0;
                currentFormation = 'V-FORM';
                activeColorTarget = null;
                qrPoints.forEach(q => q.lastScanned = -999);
                initDrones();
                initMissions();
                updateFormationButtons();
                renderMissions();
                renderTelemetry();
                document.getElementById('hdr-status').textContent = 'DISARM';
                document.getElementById('active-qr-json').textContent = '{ "durum": "QR bekleniyor" }';
                document.getElementById('qr-lock-progress').style.width = '0%';
                addLog('ROS2', 'Simülasyon sıfırlandı. Tüm birimler H pistinde.');
            }

            // Kullanıcı arayüzü olay dinleyicileri
            document.getElementById('btn-start').addEventListener('click', () => {
                if (flightPhase === 'COMPLETED') resetSimulation();
                if (flightPhase === 'DISARM') {
                    flightPhase = 'ARMING';
                    document.getElementById('hdr-status').textContent = 'ARMING';
                    addLog('MAVLINK', 'Motorlar rölanti devrine (1800 RPM) alınıyor...');
                }
                isRunning = true;
            });

            document.getElementById('btn-pause').addEventListener('click', () => {
                isRunning = false;
                document.getElementById('hdr-status').textContent = 'HOLD';
                addLog('ROS2', 'Uçuş duraklatıldı.');
            });

            document.getElementById('btn-reset').addEventListener('click', resetSimulation);
            document.getElementById('btn-leader-fail').addEventListener('click', triggerLeaderFailure);

            document.querySelectorAll('.speed-btn').forEach(btn => {
                btn.addEventListener('click', () => {
                    simSpeed = parseFloat(btn.dataset.speed);
                    document.querySelectorAll('.speed-btn').forEach(b => b.className = 'speed-btn px-1.5 py-0.5 rounded text-slate-400 hover:text-white');
                    btn.className = 'speed-btn px-1.5 py-0.5 rounded bg-cyan-500/20 text-cyan-300 font-semibold';
                });
            });

            document.querySelectorAll('.form-btn').forEach(btn => {
                btn.addEventListener('click', () => {
                    currentFormation = btn.dataset.form;
                    updateFormationButtons();
                    addLog('ROS2', `Manuel formasyon: ${currentFormation}`);
                });
            });

            // Rüzgar hızı ve yönü kaydırıcıları
            function updateWindUI() {
                const comp = getCompassName(wind.dirDeg);
                document.getElementById('wind-speed-val').textContent = `${wind.speed.toFixed(1)} m/s`;
                document.getElementById('wind-dir-val').textContent = `${wind.dirDeg}° (${comp})`;
                document.getElementById('wind-label-detail').textContent = `${wind.speed.toFixed(1)} m/s | ${wind.dirDeg}° (${comp})`;
                document.getElementById('hdr-wind').textContent = `${wind.speed.toFixed(1)} m/s ${comp}`;
            }
            document.getElementById('wind-speed-slider').addEventListener('input', e => { wind.speed = parseFloat(e.target.value); updateWindUI(); });
            document.getElementById('wind-dir-slider').addEventListener('input', e => { wind.dirDeg = parseInt(e.target.value, 10); updateWindUI(); });

            // Sürü listesinden İHA seçimi
            document.getElementById('drone-list-container').addEventListener('click', e => {
                const card = e.target.closest('.uav-card');
                if (card) {
                    selectedDroneId = parseInt(card.dataset.uav, 10);
                    renderTelemetry();
                }
            });

            // Özel QR JSON enjeksiyonu
            document.getElementById('btn-inject-json').addEventListener('click', () => {
                try {
                    const parsed = JSON.parse(document.getElementById('custom-json-input').value.trim());
                    activateQRJson(parsed, 'ENJEKSİYON');
                } catch {
                    addLog('OPENCV', 'Hata: Geçersiz JSON formatı.');
                }
            });

            // Log filtreleri
            document.querySelectorAll('.log-filter').forEach(btn => {
                btn.addEventListener('click', () => {
                    activeLogFilter = btn.dataset.filter;
                    document.querySelectorAll('.log-filter').forEach(b => b.className = 'log-filter px-2 py-0.5 rounded bg-gcs-card text-slate-400 border border-gcs-border');
                    btn.className = 'log-filter px-2 py-0.5 rounded bg-cyan-500/20 text-cyan-300 border border-cyan-500/40';
                    renderLogs();
                });
            });

            // Saha üzerindeki QR noktasına tıklama ve modal işlemleri
            simCanvas.addEventListener('click', e => {
                const rect = simCanvas.getBoundingClientRect();
                const x = ((e.clientX - rect.left) / rect.width) * FIELD_W;
                const y = ((e.clientY - rect.top) / rect.height) * FIELD_H;
                const hit = qrPoints.find(q => Math.hypot(q.x - x, q.y - y) < 26);
                if (hit) {
                    editingQrId = hit.id;
                    document.getElementById('modal-qr-title').textContent = `${hit.id} Görev Verisi`;
                    document.getElementById('modal-qr-textarea').value = JSON.stringify(hit.json, null, 2);
                    document.getElementById('modal-error').classList.add('hidden');
                    document.getElementById('qr-modal').classList.remove('hidden');
                    document.getElementById('qr-modal').classList.add('flex');
                }
            });

            function closeModal() {
                document.getElementById('qr-modal').classList.add('hidden');
                document.getElementById('qr-modal').classList.remove('flex');
                editingQrId = null;
            }
            document.getElementById('btn-close-modal').addEventListener('click', closeModal);
            document.getElementById('btn-cancel-modal').addEventListener('click', closeModal);
            document.getElementById('btn-save-modal').addEventListener('click', () => {
                try {
                    const obj = JSON.parse(document.getElementById('modal-qr-textarea').value);
                    const q = qrPoints.find(i => i.id === editingQrId);
                    if (q) q.json = obj;
                    addLog('ROS2', `${editingQrId} JSON verisi güncellendi.`);
                    closeModal();
                } catch {
                    document.getElementById('modal-error').classList.remove('hidden');
                }
            });

            // Başlangıç kurulumu
            window.addEventListener('resize', resizeCanvases);
            window.onload = function() {
                initDrones();
                initMissions();
                updateWindUI();
                updateFormationButtons();
                renderMissions();
                renderTelemetry();
                resizeCanvases();
                addLog('ROS2', 'Nexora Sürü İHA YKİ hazır. 4x F450 bağlı.');
                requestAnimationFrame(gameLoop);
            };
        })();
