/**
 * ネットワーク可視化ツール - ユーティリティ関数
 */

const Utils = (() => {
    /**
     * CIDR表記からネットワークアドレスとプレフィックス長を取得
     * @param {string} cidr - "10.0.10.0/24" のような文字列
     * @returns {{ network: number, prefix: number, mask: number }}
     */
    function parseCIDR(cidr) {
        const parts = cidr.split('/');
        const ip = parts[0];
        const prefix = parseInt(parts[1], 10);
        const network = ipToNumber(ip);
        const mask = prefix === 0 ? 0 : (~0 << (32 - prefix)) >>> 0;
        return { network: (network & mask) >>> 0, prefix, mask };
    }

    /**
     * IPアドレス文字列を32ビット整数に変換
     * @param {string} ip - "10.0.10.1" のような文字列
     * @returns {number}
     */
    function ipToNumber(ip) {
        return ip.split('.').reduce((acc, octet) => (acc << 8) + parseInt(octet, 10), 0) >>> 0;
    }

    /**
     * 32ビット整数をIPアドレス文字列に変換
     * @param {number} num
     * @returns {string}
     */
    function numberToIp(num) {
        return [
            (num >>> 24) & 255,
            (num >>> 16) & 255,
            (num >>> 8) & 255,
            num & 255
        ].join('.');
    }

    /**
     * IPアドレスが指定ネットワークに属するか判定
     * @param {string} ip - IPアドレス文字列
     * @param {string} cidr - CIDR表記のネットワーク
     * @returns {boolean}
     */
    function isIpInNetwork(ip, cidr) {
        const { network, mask } = parseCIDR(cidr);
        const ipNum = ipToNumber(ip);
        return ((ipNum & mask) >>> 0) === network;
    }

    /**
     * セグメントのプレフィックス長を取得
     * @param {object} segment
     * @returns {number}
     */
    function getPrefix(segment) {
        return parseCIDR(segment.network).prefix;
    }

    /**
     * セグメントがP2P (/30 or /31) かどうかを判定
     * @param {object} segment
     * @returns {boolean}
     */
    function isP2PSegment(segment) {
        const prefix = getPrefix(segment);
        return prefix >= 30;
    }

    /**
     * セグメントが渡り（Transit）かどうかを判定
     * @param {object} segment
     * @returns {boolean}
     */
    function isTransitSegment(segment) {
        return segment.type === 'Transit' && !isP2PSegment(segment);
    }

    /**
     * 機器のインターフェースからセグメントを特定
     * @param {object} iface - インターフェースオブジェクト
     * @param {Array} segments - セグメント配列
     * @returns {object|null}
     */
    function findSegmentForInterface(iface, segments) {
        // まずvlanIdでマッチ
        if (iface.vlanId !== null && iface.vlanId !== undefined) {
            const seg = segments.find(s => s.vlanId === iface.vlanId);
            if (seg) return seg;
        }
        // vlanIdがnullの場合、IPアドレスとネットワークでマッチ
        if (iface.ip) {
            return segments.find(s => isIpInNetwork(iface.ip, s.network)) || null;
        }
        return null;
    }

    /**
     * 機器のタイプに応じた表示用ラベルを返す
     * @param {string} type
     * @returns {string}
     */
    function deviceTypeLabel(type) {
        const labels = {
            'Router': 'ルーター',
            'L3Switch': 'L3スイッチ',
            'Firewall': 'ファイアウォール',
            'Server': 'サーバー',
            'L2Switch': 'L2スイッチ'
        };
        return labels[type] || type;
    }

    /**
     * セグメントタイプに応じた色を取得
     * @param {string} segType
     * @param {object} policies
     * @returns {string}
     */
    function getSegmentColor(segType, policies) {
        if (policies && policies.segmentTypes && policies.segmentTypes[segType]) {
            return policies.segmentTypes[segType].color;
        }
        return '#666666';
    }

    /**
     * 機器タイプに応じた色を取得
     * @param {string} deviceType
     * @returns {string}
     */
    function getDeviceColor(deviceType) {
        const colors = {
            'Router': '#e74c3c',
            'L3Switch': '#3498db',
            'Firewall': '#e67e22',
            'Server': '#2ecc71',
            'L2Switch': '#9b59b6'
        };
        return colors[deviceType] || '#95a5a6';
    }

    /**
     * トポロジ用のノードとエッジを構築
     * @param {object} data - networkData
     * @returns {{ nodes: Array, edges: Array }}
     */
    function buildTopology(data) {
        const nodes = [];
        const edges = [];
        const segmentNodeMap = {};

        // セグメントノードを作成（P2P以外）
        data.segments.forEach(seg => {
            if (isP2PSegment(seg)) return; // P2Pはエッジとして表現

            const nodeType = isTransitSegment(seg) ? 'transit-segment' : 'segment';
            const node = {
                id: `seg-${seg.network}`,
                label: seg.name,
                network: seg.network,
                nodeType: nodeType,
                segmentType: seg.type,
                color: getSegmentColor(seg.type, data.policies),
                data: seg
            };
            nodes.push(node);
            segmentNodeMap[seg.network] = node;
            if (seg.vlanId !== null && seg.vlanId !== undefined) {
                segmentNodeMap[`vlan-${seg.vlanId}`] = node;
            }
        });

        // 機器ノードを作成
        data.devices.forEach(dev => {
            const node = {
                id: dev.id,
                label: dev.name,
                nodeType: 'device',
                deviceType: dev.type,
                color: getDeviceColor(dev.type),
                data: dev
            };
            nodes.push(node);

            // 機器の各インターフェースからセグメントへのエッジを生成
            dev.interfaces.forEach(iface => {
                const seg = findSegmentForInterface(iface, data.segments);
                if (!seg) return;

                if (isP2PSegment(seg)) {
                    // P2Pセグメントの場合は、同じセグメントに接続する他の機器を探して直接結ぶ
                    // （後で処理）
                    return;
                }

                const segNodeId = `seg-${seg.network}`;
                if (segmentNodeMap[seg.network]) {
                    edges.push({
                        source: dev.id,
                        target: segNodeId,
                        label: `${iface.name} (${iface.ip})`,
                        edgeType: 'segment-connection',
                        data: { iface, segment: seg }
                    });
                }
            });
        });

        // P2Pセグメントのエッジを生成（同じP2Pセグメントに接続する機器同士を直結）
        data.segments.filter(isP2PSegment).forEach(seg => {
            const connectedDevices = [];
            data.devices.forEach(dev => {
                dev.interfaces.forEach(iface => {
                    const matchedSeg = findSegmentForInterface(iface, [seg]);
                    if (matchedSeg) {
                        connectedDevices.push({ device: dev, iface });
                    }
                });
            });

            // 接続された機器ペアでエッジを生成
            for (let i = 0; i < connectedDevices.length; i++) {
                for (let j = i + 1; j < connectedDevices.length; j++) {
                    edges.push({
                        source: connectedDevices[i].device.id,
                        target: connectedDevices[j].device.id,
                        label: seg.name,
                        edgeType: 'p2p',
                        data: {
                            segment: seg,
                            sourceIface: connectedDevices[i].iface,
                            targetIface: connectedDevices[j].iface
                        }
                    });
                }
            }
        });

        return { nodes, edges };
    }

    // Public API
    return {
        parseCIDR,
        ipToNumber,
        numberToIp,
        isIpInNetwork,
        getPrefix,
        isP2PSegment,
        isTransitSegment,
        findSegmentForInterface,
        deviceTypeLabel,
        getSegmentColor,
        getDeviceColor,
        buildTopology
    };
})();
