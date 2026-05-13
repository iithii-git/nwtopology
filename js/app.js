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
            html += `<div class="detail-section">
                <div class="detail-section__title">基本情報</div>
                <div class="detail-row"><span class="detail-row__key">ID</span><span class="detail-row__value">${d.data.id}</span></div>
                <div class="detail-row"><span class="detail-row__key">タイプ</span><span class="detail-row__value"><span class="detail-badge" style="background:${d.color}22;color:${d.color}">${Utils.deviceTypeLabel(d.deviceType)}</span></span></div>
                <div class="detail-row"><span class="detail-row__key">ロケーション</span><span class="detail-row__value">${d.data.location}</span></div>
            </div>`;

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

            if (d.data.routes && d.data.routes.length > 0) {
                html += `<div class="detail-section">
                    <div class="detail-section__title">ルーティングテーブル</div>
                    <table class="route-table"><thead><tr><th>宛先</th><th>ネクストホップ</th></tr></thead><tbody>`;
                d.data.routes.forEach(r => {
                    html += `<tr><td>${r.destination}</td><td>${r.nextHop}</td></tr>`;
                });
                html += '</tbody></table></div>';
            }
        } else {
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
                    html += `<div class="interface-card">
                        <div class="interface-card__name">${c.device.name} (${c.device.id})</div>
                        <div class="interface-card__detail"><span>IF:</span><code>${c.iface.name}</code></div>
                        <div class="interface-card__detail"><span>IP:</span><code>${c.iface.ip}</code></div>
                    </div>`;
                });
                html += '</div>';
            }
        }

        return html;
    }

    function updateStatusBar() {
        const devCount = networkData.devices.length;
        const segCount = networkData.segments.length;
        const linkCount = networkData.links.length;
        document.getElementById('status-info').textContent = `機器: ${devCount} | セグメント: ${segCount} | リンク: ${linkCount}`;
    }

    return { init, switchTab, showSidePanel, hideSidePanel, navigateToTopologyNode };
})();

// Start the application
document.addEventListener('DOMContentLoaded', () => App.init());
