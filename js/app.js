/**
 * ネットワーク可視化ツール - メインアプリケーション
 */
const App = (() => {
    let currentView = 'topology';

    function init() {
        // Initialize views
        TopologyView.init('topology-svg', networkData);
        DataView.init('data-view-content', networkData);

        // Tab switching
        document.querySelectorAll('.tab').forEach(tab => {
            tab.addEventListener('click', () => switchTab(tab.dataset.view));
        });

        // Search
        const searchInput = document.getElementById('search-input');
        const searchClear = document.getElementById('search-clear');
        const searchResults = document.getElementById('search-results');

        searchInput.addEventListener('input', () => {
            const q = searchInput.value.trim();
            searchClear.classList.toggle('visible', q.length > 0);
            if (q.length >= 1) {
                showSearchResults(q);
            } else {
                searchResults.classList.remove('visible');
            }
        });

        searchInput.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') {
                searchInput.value = '';
                searchClear.classList.remove('visible');
                searchResults.classList.remove('visible');
            }
        });

        searchClear.addEventListener('click', () => {
            searchInput.value = '';
            searchClear.classList.remove('visible');
            searchResults.classList.remove('visible');
        });

        // Close search results on outside click
        document.addEventListener('click', (e) => {
            if (!e.target.closest('.search-container') && !e.target.closest('.search-results')) {
                searchResults.classList.remove('visible');
            }
        });

        // Side panel close
        document.getElementById('side-panel-close').addEventListener('click', hideSidePanel);

        // Zoom controls
        document.getElementById('btn-zoom-in').addEventListener('click', () => TopologyView.zoomIn());
        document.getElementById('btn-zoom-out').addEventListener('click', () => TopologyView.zoomOut());
        document.getElementById('btn-fit').addEventListener('click', () => TopologyView.fitView(true));

        // Window resize
        window.addEventListener('resize', () => TopologyView.resize());

        // Update status bar
        updateStatusBar();

        // Initialize simulation (Phase 3)
        initSimulation();
    }

    function switchTab(view) {
        currentView = view;
        document.querySelectorAll('.tab').forEach(t => t.classList.toggle('active', t.dataset.view === view));
        document.querySelectorAll('.view').forEach(v => v.classList.toggle('active', v.id === `${view}-view`));
    }

    function showSearchResults(query) {
        const results = TopologyView.searchNodes(query);
        const container = document.getElementById('search-results');

        if (results.length === 0) {
            container.innerHTML = '<div class="empty-state" style="height:80px;font-size:12px;">一致する項目がありません</div>';
            container.classList.add('visible');
            return;
        }

        container.innerHTML = results.slice(0, 10).map(n => {
            let detail = '';
            if (n.nodeType === 'device') {
                detail = n.data.interfaces.map(i => i.ip).join(', ');
            } else {
                detail = n.data.network;
            }
            return `<div class="search-result-item" onclick="App.navigateToTopologyNode('${n.id}')">
                <div class="search-result-item__icon" style="background:${n.color}"></div>
                <div class="search-result-item__info">
                    <div class="search-result-item__name">${n.label}</div>
                    <div class="search-result-item__detail">${detail}</div>
                </div>
            </div>`;
        }).join('');

        container.classList.add('visible');
    }

    function navigateToTopologyNode(nodeId) {
        switchTab('topology');
        document.getElementById('search-results').classList.remove('visible');
        setTimeout(() => TopologyView.focusNode(nodeId), 100);
    }

    /**
     * トポロジノードからデータビューの該当行にナビゲート
     * @param {string} nodeId - デバイスIDまたはセグメントID
     */
    function navigateToDataView(nodeId) {
        switchTab('data');
        setTimeout(() => {
            DataView.highlightRow(nodeId);
        }, 150);
    }

    function showSidePanel(nodeData) {
        const panel = document.getElementById('side-panel');
        const title = document.getElementById('side-panel-title');
        const body = document.getElementById('side-panel-body');

        title.textContent = nodeData.label;
        body.innerHTML = buildDetailContent(nodeData);
        panel.classList.add('open');
    }

    function hideSidePanel() {
        document.getElementById('side-panel').classList.remove('open');
        TopologyView.deselectAll();
    }

    function buildDetailContent(d) {
        let html = '';

        if (d.nodeType === 'device') {
            // --- Basic Info ---
            html += `<div class="detail-section">
                <div class="detail-section__title">基本情報</div>
                <div class="detail-row"><span class="detail-row__key">ID</span><span class="detail-row__value">${d.data.id}</span></div>
                <div class="detail-row"><span class="detail-row__key">タイプ</span><span class="detail-row__value"><span class="detail-badge" style="background:${d.color}22;color:${d.color}">${Utils.deviceTypeLabel(d.deviceType)}</span></span></div>
                <div class="detail-row"><span class="detail-row__key">ロケーション</span><span class="detail-row__value">${d.data.location}</span></div>
            </div>`;

            // --- L3 Group membership ---
            if (networkData.l3Groups) {
                const groups = networkData.l3Groups.filter(g => g.members.includes(d.data.id));
                if (groups.length > 0) {
                    html += `<div class="detail-section">
                        <div class="detail-section__title">所属グループ</div>`;
                    groups.forEach(group => {
                        html += `<div class="detail-row">
                            <span class="detail-row__key">${group.type}</span>
                            <span class="detail-row__value"><span class="detail-badge" style="background:${group.color}22;color:${group.color}">${group.name}</span></span>
                        </div>`;
                    });
                    html += '</div>';
                }
            }

            // --- Interfaces ---
            html += `<div class="detail-section">
                <div class="detail-section__title">インターフェース</div>`;
            d.data.interfaces.forEach(iface => {
                const seg = Utils.findSegmentForInterface(iface, networkData.segments);
                html += `<div class="interface-card">
                    <div class="interface-card__name">${iface.name}</div>
                    <div class="interface-card__detail"><span>IP:</span><code>${iface.ip}</code></div>
                    <div class="interface-card__detail"><span>VLAN:</span><code>${iface.vlanId !== null ? iface.vlanId : 'N/A'}</code></div>
                    ${seg ? `<div class="interface-card__detail"><span>セグメント:</span><code>${seg.name}</code></div>` : ''}
                </div>`;
            });
            html += '</div>';

            // --- Routing Table ---
            if (d.data.routes && d.data.routes.length > 0) {
                html += `<div class="detail-section">
                    <div class="detail-section__title">ルーティングテーブル</div>
                    <table class="route-table"><thead><tr><th>宛先</th><th>ネクストホップ</th></tr></thead><tbody>`;
                d.data.routes.forEach(r => {
                    // Find the device that owns the next-hop IP for clickable interaction
                    let nhDeviceId = null;
                    if (r.nextHop && r.nextHop !== 'Connected') {
                        networkData.devices.forEach(dev => {
                            dev.interfaces.forEach(iface => {
                                if (iface.ip === r.nextHop) nhDeviceId = dev.id;
                            });
                        });
                    }
                    const nhClass = nhDeviceId ? 'route-nexthop-link' : '';
                    const nhOnclick = nhDeviceId ? `onclick="App.navigateToTopologyNode('${nhDeviceId}')"` : '';
                    html += `<tr><td>${r.destination}</td><td class="${nhClass}" ${nhOnclick}>${r.nextHop}</td></tr>`;
                });
                html += '</tbody></table></div>';
            }

            // --- ACL ---
            if (d.data.acl && d.data.acl.length > 0) {
                html += `<div class="detail-section">
                    <div class="detail-section__title">アクセス制御リスト (ACL)</div>`;
                d.data.acl.forEach(aclGroup => {
                    html += `<div class="acl-group">
                        <div class="acl-group__header">
                            <span class="acl-group__name">${aclGroup.name}</span>
                            <span class="acl-group__dir badge-direction badge-direction--${aclGroup.direction}">${aclGroup.direction === 'inbound' ? '⬇ Inbound' : '⬆ Outbound'}</span>
                        </div>
                        <div class="acl-group__iface">IF: <code>${aclGroup.interface}</code></div>
                        <table class="acl-table">
                            <thead><tr><th>#</th><th>Action</th><th>Proto</th><th>Src</th><th>Dst</th><th>Port</th></tr></thead>
                            <tbody>`;
                    aclGroup.rules.forEach(rule => {
                        const actionClass = rule.action === 'permit' ? 'acl-permit' : 'acl-deny';
                        html += `<tr class="${actionClass}">
                            <td>${rule.seq}</td>
                            <td><span class="acl-action-badge acl-action-badge--${rule.action}">${rule.action.toUpperCase()}</span></td>
                            <td>${rule.protocol}</td>
                            <td class="mono">${rule.src}</td>
                            <td class="mono">${rule.dst}</td>
                            <td>${rule.dstPort || '-'}</td>
                        </tr>`;
                    });
                    html += `</tbody></table></div>`;
                });
                html += '</div>';
            }

            // --- Navigate to Data View button ---
            html += `<div class="detail-section">
                <button class="detail-nav-btn" onclick="App.navigateToDataView('${d.data.id}')">
                    <svg viewBox="0 0 24 24" width="14" height="14" style="fill:currentColor;vertical-align:-2px;margin-right:4px"><path d="M3 3h18v2H3V3zm0 4h12v2H3V7zm0 4h18v2H3v-2zm0 4h12v2H3v-2zm0 4h18v2H3v-2z"/></svg>
                    データビューで表示
                </button>
            </div>`;

        } else {
            // --- Segment Info ---
            html += `<div class="detail-section">
                <div class="detail-section__title">セグメント情報</div>
                <div class="detail-row"><span class="detail-row__key">ネットワーク</span><span class="detail-row__value">${d.data.network}</span></div>
                <div class="detail-row"><span class="detail-row__key">タイプ</span><span class="detail-row__value"><span class="detail-badge" style="background:${d.color}22;color:${d.color}">${d.data.type}</span></span></div>
                <div class="detail-row"><span class="detail-row__key">VLAN</span><span class="detail-row__value">${d.data.vlanId !== null ? d.data.vlanId : '-'}</span></div>
                <div class="detail-row"><span class="detail-row__key">ロケーション</span><span class="detail-row__value">${d.data.location}</span></div>
                ${d.data.gateway ? `<div class="detail-row"><span class="detail-row__key">ゲートウェイ</span><span class="detail-row__value">${d.data.gateway}</span></div>` : ''}
                <div class="detail-row"><span class="detail-row__key">説明</span><span class="detail-row__value">${d.data.description || '-'}</span></div>
            </div>`;

            // Show connected devices
            const connected = [];
            networkData.devices.forEach(dev => {
                dev.interfaces.forEach(iface => {
                    const seg = Utils.findSegmentForInterface(iface, [d.data]);
                    if (seg) connected.push({ device: dev, iface });
                });
            });
            if (connected.length > 0) {
                html += `<div class="detail-section"><div class="detail-section__title">接続機器</div>`;
                connected.forEach(c => {
                    html += `<div class="interface-card" onclick="App.navigateToTopologyNode('${c.device.id}')" style="cursor:pointer">
                        <div class="interface-card__name">${c.device.name} (${c.device.id})</div>
                        <div class="interface-card__detail"><span>IF:</span><code>${c.iface.name}</code></div>
                        <div class="interface-card__detail"><span>IP:</span><code>${c.iface.ip}</code></div>
                    </div>`;
                });
                html += '</div>';
            }

            // --- Navigate to Data View button ---
            html += `<div class="detail-section">
                <button class="detail-nav-btn" onclick="App.navigateToDataView('seg-${d.data.network}')">
                    <svg viewBox="0 0 24 24" width="14" height="14" style="fill:currentColor;vertical-align:-2px;margin-right:4px"><path d="M3 3h18v2H3V3zm0 4h12v2H3V7zm0 4h18v2H3v-2zm0 4h12v2H3v-2zm0 4h18v2H3v-2z"/></svg>
                    データビューで表示
                </button>
            </div>`;
        }

        return html;
    }

    function updateStatusBar() {
        const devCount = networkData.devices.length;
        const segCount = networkData.segments.length;
        const linkCount = networkData.links.length;
        const groupCount = networkData.l3Groups ? networkData.l3Groups.length : 0;
        document.getElementById('status-info').textContent = `機器: ${devCount} | セグメント: ${segCount} | リンク: ${linkCount} | L3グループ: ${groupCount}`;
    }

    // --- Phase 3: Simulation UI ---

    function initSimulation() {
        Traceroute.init(networkData);

        // Populate source/destination selects
        const ips = Traceroute.getIpList();
        const srcSelect = document.getElementById('sim-source');
        const dstSelect = document.getElementById('sim-dest');

        ips.forEach(item => {
            const optSrc = document.createElement('option');
            optSrc.value = item.ip;
            optSrc.textContent = `${item.ip} (${item.deviceName} - ${item.ifaceName})`;
            srcSelect.appendChild(optSrc);

            const optDst = document.createElement('option');
            optDst.value = item.ip;
            optDst.textContent = `${item.ip} (${item.deviceName} - ${item.ifaceName})`;
            dstSelect.appendChild(optDst);
        });

        // Default: select first and last
        if (ips.length >= 2) {
            srcSelect.selectedIndex = ips.length - 1; // SV01
            dstSelect.selectedIndex = 0; // RT01's first IP or whatever
        }

        // Panel toggle
        const panelToggle = document.getElementById('sim-panel-toggle');
        const panelBody = document.getElementById('sim-panel-body');
        panelToggle.addEventListener('click', () => {
            const panel = document.getElementById('sim-panel');
            panel.classList.toggle('collapsed');
        });

        // Run button
        document.getElementById('sim-run').addEventListener('click', runSimulation);

        // Stop button
        document.getElementById('sim-stop').addEventListener('click', () => {
            Traceroute.stop();
            document.getElementById('sim-results').innerHTML = '<div class="sim-result-msg">シミュレーション停止</div>';
        });
    }

    function runSimulation() {
        const srcIp = document.getElementById('sim-source').value;
        const dstIp = document.getElementById('sim-dest').value;
        const protocol = document.getElementById('sim-protocol').value;
        const port = document.getElementById('sim-port').value;

        if (!srcIp || !dstIp) return;
        if (srcIp === dstIp) {
            document.getElementById('sim-results').innerHTML = '<div class="sim-result-msg sim-result-msg--warn">送信元と宛先が同じです</div>';
            return;
        }

        // Switch to topology view if not already
        switchTab('topology');

        // Run trace
        const result = Traceroute.run(srcIp, dstIp, protocol, port, (traceResult) => {
            renderSimResults(traceResult, srcIp, dstIp);
        });
    }

    function renderSimResults(result, srcIp, dstIp) {
        const container = document.getElementById('sim-results');

        let statusClass = result.success ? 'sim-result-status--success' : 'sim-result-status--fail';
        let statusText = result.success ? '✓ 到達成功' : '✕ 到達失敗';
        if (result.droppedAt) {
            statusText = '🛡 ACLにより遮断';
            statusClass = 'sim-result-status--blocked';
        }

        let html = `<div class="sim-result-status ${statusClass}">${statusText}</div>`;
        html += `<div class="sim-result-path-label">${srcIp} → ${dstIp}</div>`;

        if (result.error) {
            html += `<div class="sim-result-msg sim-result-msg--error">${result.error}</div>`;
        }

        // Hop list
        html += '<div class="sim-hop-list">';
        result.hops.forEach((hop, i) => {
            let hopIcon = '→';
            let hopClass = 'sim-hop--forward';
            if (hop.action === 'origin') { hopIcon = '◉'; hopClass = 'sim-hop--origin'; }
            else if (hop.action === 'destination') { hopIcon = '◎'; hopClass = 'sim-hop--dest'; }
            else if (hop.action === 'denied') { hopIcon = '✕'; hopClass = 'sim-hop--denied'; }
            else if (hop.action === 'no-route') { hopIcon = '?'; hopClass = 'sim-hop--noroute'; }

            const clickable = hop.deviceId ? `onclick="App.navigateToTopologyNode('${hop.deviceId}')"` : '';
            html += `<div class="sim-hop ${hopClass}" ${clickable}>
                <span class="sim-hop__icon">${hopIcon}</span>
                <span class="sim-hop__num">${i + 1}</span>
                <span class="sim-hop__name">${hop.deviceName}</span>
                <span class="sim-hop__detail">${hop.detail}</span>
            </div>`;
        });
        html += '</div>';

        container.innerHTML = html;
    }

    return { init, switchTab, showSidePanel, hideSidePanel, navigateToTopologyNode, navigateToDataView };
})();

// Start the application
document.addEventListener('DOMContentLoaded', () => App.init());
