/**
 * ネットワーク可視化ツール - データビュー
 */
const DataView = (() => {
    let container, data;

    function init(containerId, networkData) {
        container = document.getElementById(containerId);
        data = networkData;
        render();
    }

    function render() {
        container.innerHTML = '';
        const w = document.createElement('div');
        w.className = 'animate-fade-in';
        w.innerHTML = `<div class="data-view__header"><h2 class="data-view__title">IP管理台帳</h2></div>`;
        w.appendChild(createSegmentsTable());
        w.appendChild(createDevicesTable());
        w.appendChild(createIpTable());
        if (data.l3Groups && data.l3Groups.length > 0) {
            w.appendChild(createL3GroupsTable());
        }
        w.appendChild(createLinksTable());
        container.appendChild(w);
    }

    function createSegmentsTable() {
        const s = document.createElement('div');
        s.className = 'data-section';
        const rows = data.segments.map(seg => `<tr data-row-id="seg-${seg.network}" onclick="App.navigateToTopologyNode('seg-${seg.network}')">
            <td class="mono">${seg.vlanId !== null ? seg.vlanId : '-'}</td>
            <td class="mono">${seg.network}</td><td>${seg.name}</td>
            <td><span class="badge badge--${seg.type.toLowerCase()}">${seg.type}</span></td>
            <td>${seg.location}</td><td class="mono">${seg.gateway || '-'}</td>
            <td>${seg.description || ''}</td></tr>`).join('');
        s.innerHTML = `<h3 class="data-section__title">セグメント一覧<span class="count-badge">${data.segments.length}</span></h3>
        <div class="data-table-wrapper"><table class="data-table" id="segments-table">
        <thead><tr><th>VLAN</th><th>ネットワーク</th><th>名前</th><th>タイプ</th><th>ロケーション</th><th>ゲートウェイ</th><th>説明</th></tr></thead>
        <tbody>${rows}</tbody></table></div>`;
        return s;
    }

    function createDevicesTable() {
        const s = document.createElement('div');
        s.className = 'data-section';
        const rows = data.devices.map(dev => {
            const t = dev.type.toLowerCase();
            const bc = t === 'server' ? 'badge--device-server' : `badge--${t}`;
            // Show L3 group membership
            let groupLabels = '';
            if (data.l3Groups) {
                data.l3Groups.forEach(g => {
                    if (g.members.includes(dev.id)) {
                        groupLabels += `<span class="badge" style="background:${g.color}22;color:${g.color};margin-left:4px">${g.name}</span>`;
                    }
                });
            }
            return `<tr data-row-id="${dev.id}" onclick="App.navigateToTopologyNode('${dev.id}')">
            <td class="mono">${dev.id}</td><td>${dev.name}</td>
            <td><span class="badge ${bc}">${Utils.deviceTypeLabel(dev.type)}</span></td>
            <td>${dev.location}</td><td>${dev.interfaces.length}</td>
            <td>${groupLabels || '-'}</td></tr>`;
        }).join('');
        s.innerHTML = `<h3 class="data-section__title">機器一覧<span class="count-badge">${data.devices.length}</span></h3>
        <div class="data-table-wrapper"><table class="data-table" id="devices-table">
        <thead><tr><th>ID</th><th>名前</th><th>タイプ</th><th>ロケーション</th><th>IF数</th><th>所属グループ</th></tr></thead>
        <tbody>${rows}</tbody></table></div>`;
        return s;
    }

    function createIpTable() {
        const s = document.createElement('div');
        s.className = 'data-section';
        const assignments = [];
        data.devices.forEach(dev => {
            dev.interfaces.forEach(iface => {
                const seg = Utils.findSegmentForInterface(iface, data.segments);
                assignments.push({ devId: dev.id, devName: dev.name, iface: iface.name, ip: iface.ip, vlan: iface.vlanId, segName: seg ? seg.name : '-', net: seg ? seg.network : '-' });
            });
        });
        const rows = assignments.map(a => `<tr data-row-id="${a.devId}" onclick="App.navigateToTopologyNode('${a.devId}')">
            <td class="mono">${a.devId}</td><td>${a.devName}</td><td class="mono">${a.iface}</td>
            <td class="mono">${a.ip}</td><td class="mono">${a.vlan !== null ? a.vlan : '-'}</td>
            <td>${a.segName}</td><td class="mono">${a.net}</td></tr>`).join('');
        s.innerHTML = `<h3 class="data-section__title">IPアドレス割り当て一覧<span class="count-badge">${assignments.length}</span></h3>
        <div class="data-table-wrapper"><table class="data-table" id="ip-table">
        <thead><tr><th>機器ID</th><th>機器名</th><th>IF</th><th>IPアドレス</th><th>VLAN</th><th>セグメント</th><th>ネットワーク</th></tr></thead>
        <tbody>${rows}</tbody></table></div>`;
        return s;
    }

    function createL3GroupsTable() {
        const s = document.createElement('div');
        s.className = 'data-section';
        const rows = data.l3Groups.map(g => `<tr data-row-id="${g.id}">
            <td><span class="badge" style="background:${g.color}22;color:${g.color}">${g.name}</span></td>
            <td>${g.type}</td>
            <td>${g.members.join(', ')}</td>
            <td>${g.description || '-'}</td></tr>`).join('');
        s.innerHTML = `<h3 class="data-section__title">L3論理グループ一覧<span class="count-badge">${data.l3Groups.length}</span></h3>
        <div class="data-table-wrapper"><table class="data-table" id="l3groups-table">
        <thead><tr><th>グループ名</th><th>タイプ</th><th>メンバー</th><th>説明</th></tr></thead>
        <tbody>${rows}</tbody></table></div>`;
        return s;
    }

    function createLinksTable() {
        const s = document.createElement('div');
        s.className = 'data-section';
        const rows = data.links.map(l => `<tr><td class="mono">${l.source}</td><td class="mono">${l.target}</td>
            <td><span class="badge badge--transit">${l.type}</span></td><td>${l.speed}</td></tr>`).join('');
        s.innerHTML = `<h3 class="data-section__title">物理リンク一覧<span class="count-badge">${data.links.length}</span></h3>
        <div class="data-table-wrapper"><table class="data-table" id="links-table">
        <thead><tr><th>送信元</th><th>宛先</th><th>タイプ</th><th>速度</th></tr></thead>
        <tbody>${rows}</tbody></table></div>`;
        return s;
    }

    /**
     * 指定したIDに一致するテーブル行をハイライトしてスクロール
     * @param {string} nodeId - デバイスIDまたはセグメントID (例: "RT01", "seg-10.0.10.0/24")
     */
    function highlightRow(nodeId) {
        // Remove existing highlights
        container.querySelectorAll('.data-table-row-highlight').forEach(el => {
            el.classList.remove('data-table-row-highlight');
        });

        // Find matching rows
        const matchingRows = container.querySelectorAll(`tr[data-row-id="${CSS.escape(nodeId)}"]`);

        if (matchingRows.length > 0) {
            matchingRows.forEach(row => {
                row.classList.add('data-table-row-highlight');
            });

            // Scroll the first matching row into view
            matchingRows[0].scrollIntoView({ behavior: 'smooth', block: 'center' });

            // Auto-remove highlight after some time
            setTimeout(() => {
                matchingRows.forEach(row => {
                    row.classList.remove('data-table-row-highlight');
                });
            }, 4000);
        }
    }

    return { init, highlightRow };
})();
