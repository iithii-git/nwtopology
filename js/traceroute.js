/**
 * ネットワーク可視化ツール - トレースルート・シミュレーション
 * ルーティングテーブルに基づく経路計算とアニメーション
 */

const Traceroute = (() => {
    let networkDataRef = null;
    let animationTimer = null;
    let isRunning = false;

    function init(data) {
        networkDataRef = data;
    }

    /**
     * 全デバイスのリストを返す（UI用）
     */
    function getDeviceList() {
        if (!networkDataRef) return [];
        return networkDataRef.devices.map(d => ({
            id: d.id,
            name: d.name,
            type: d.type,
            ips: d.interfaces.map(i => i.ip)
        }));
    }

    /**
     * 全IPアドレスのリストを返す（UI用）
     */
    function getIpList() {
        if (!networkDataRef) return [];
        const ips = [];
        networkDataRef.devices.forEach(dev => {
            dev.interfaces.forEach(iface => {
                ips.push({
                    ip: iface.ip,
                    deviceId: dev.id,
                    deviceName: dev.name,
                    ifaceName: iface.name
                });
            });
        });
        return ips;
    }

    /**
     * 宛先IPに対してルーティングテーブルからベストマッチを探す（最長一致）
     * @param {Array} routes - ルーティングテーブル
     * @param {string} destIp - 宛先IPアドレス
     * @returns {object|null} マッチしたルート
     */
    function findBestRoute(routes, destIp) {
        if (!routes || routes.length === 0) return null;

        let bestRoute = null;
        let bestPrefix = -1;

        routes.forEach(route => {
            if (route.nextHop === 'Connected') {
                // Connected route - check if dest is in the network
                const { network, prefix, mask } = Utils.parseCIDR(route.destination);
                const destNum = Utils.ipToNumber(destIp);
                if (((destNum & mask) >>> 0) === network) {
                    if (prefix > bestPrefix) {
                        bestPrefix = prefix;
                        bestRoute = route;
                    }
                }
            } else {
                const { network, prefix, mask } = Utils.parseCIDR(route.destination);
                const destNum = Utils.ipToNumber(destIp);
                if (((destNum & mask) >>> 0) === network) {
                    if (prefix > bestPrefix) {
                        bestPrefix = prefix;
                        bestRoute = route;
                    }
                }
            }
        });

        return bestRoute;
    }

    /**
     * IPアドレスからデバイスを特定
     * @param {string} ip
     * @returns {object|null} { device, iface }
     */
    function findDeviceByIp(ip) {
        if (!networkDataRef) return null;
        for (const dev of networkDataRef.devices) {
            for (const iface of dev.interfaces) {
                if (iface.ip === ip) {
                    return { device: dev, iface };
                }
            }
        }
        return null;
    }

    /**
     * デバイスIDからデバイスを取得
     */
    function findDeviceById(id) {
        if (!networkDataRef) return null;
        return networkDataRef.devices.find(d => d.id === id) || null;
    }

    /**
     * ACLチェック: 指定デバイスのACLに対して通信がPermitかDenyかを判定
     * @param {object} device - チェック対象デバイス
     * @param {string} srcIp - 送信元IP
     * @param {string} dstIp - 宛先IP
     * @param {string} protocol - プロトコル (tcp/udp/icmp/ip)
     * @param {string} dstPort - 宛先ポート
     * @returns {{ allowed: boolean, matchedRule: object|null, aclName: string }}
     */
    function checkAcl(device, srcIp, dstIp, protocol, dstPort) {
        if (!device.acl || device.acl.length === 0) {
            return { allowed: true, matchedRule: null, aclName: null };
        }

        for (const aclGroup of device.acl) {
            for (const rule of aclGroup.rules) {
                if (matchAclRule(rule, srcIp, dstIp, protocol, dstPort)) {
                    return {
                        allowed: rule.action === 'permit',
                        matchedRule: rule,
                        aclName: aclGroup.name
                    };
                }
            }
        }

        // Implicit deny
        return {
            allowed: false,
            matchedRule: { seq: 'implicit', action: 'deny', description: 'Implicit deny all' },
            aclName: 'implicit'
        };
    }

    /**
     * ACLルールが通信にマッチするかチェック
     */
    function matchAclRule(rule, srcIp, dstIp, protocol, dstPort) {
        // Protocol check
        if (rule.protocol !== 'ip' && rule.protocol !== protocol) {
            return false;
        }

        // Source check
        if (rule.src !== 'any') {
            if (rule.src.includes('/')) {
                if (!Utils.isIpInNetwork(srcIp, rule.src)) return false;
            } else {
                if (rule.src !== srcIp) return false;
            }
        }

        // Destination check
        if (rule.dst !== 'any') {
            if (rule.dst.includes('/')) {
                if (!Utils.isIpInNetwork(dstIp, rule.dst)) return false;
            } else {
                if (rule.dst !== dstIp) return false;
            }
        }

        // Port check
        if (rule.dstPort && rule.dstPort !== '-' && dstPort && dstPort !== '-') {
            if (rule.dstPort !== dstPort) return false;
        }

        return true;
    }

    /**
     * トレースルートを実行: 経路を計算
     * @param {string} srcIp - 送信元IP
     * @param {string} dstIp - 宛先IP
     * @param {string} protocol - プロトコル
     * @param {string} dstPort - 宛先ポート
     * @returns {object} 計算結果
     */
    function calculateRoute(srcIp, dstIp, protocol, dstPort) {
        const result = {
            hops: [],
            success: false,
            error: null,
            droppedAt: null
        };

        // Find source device
        const srcInfo = findDeviceByIp(srcIp);
        if (!srcInfo) {
            result.error = `送信元IP ${srcIp} に対応するデバイスが見つかりません`;
            return result;
        }

        // Check if destination is on the same device
        const dstOnSrc = srcInfo.device.interfaces.find(i => i.ip === dstIp);
        if (dstOnSrc) {
            result.hops.push({
                deviceId: srcInfo.device.id,
                deviceName: srcInfo.device.name,
                ip: srcIp,
                action: 'origin',
                detail: '送信元'
            });
            result.success = true;
            return result;
        }

        const visited = new Set();
        let currentDevice = srcInfo.device;
        let hopCount = 0;
        const maxHops = 20;

        // Add source
        result.hops.push({
            deviceId: currentDevice.id,
            deviceName: currentDevice.name,
            ip: srcIp,
            action: 'origin',
            detail: '送信元'
        });

        while (hopCount < maxHops) {
            hopCount++;

            // Check if we've visited this device (loop detection)
            if (visited.has(currentDevice.id)) {
                result.error = `ルーティングループを検出しました (${currentDevice.id})`;
                break;
            }
            visited.add(currentDevice.id);

            // Check ACL on this device
            const aclResult = checkAcl(currentDevice, srcIp, dstIp, protocol, dstPort);
            if (!aclResult.allowed) {
                result.hops.push({
                    deviceId: currentDevice.id,
                    deviceName: currentDevice.name,
                    ip: null,
                    action: 'denied',
                    detail: `ACL "${aclResult.aclName}" によりDeny (${aclResult.matchedRule.description || ''})`,
                    aclRule: aclResult.matchedRule
                });
                result.droppedAt = currentDevice.id;
                break;
            }

            // Find best route
            const bestRoute = findBestRoute(currentDevice.routes, dstIp);
            if (!bestRoute) {
                result.error = `${currentDevice.name} にて宛先 ${dstIp} へのルートが見つかりません`;
                result.hops.push({
                    deviceId: currentDevice.id,
                    deviceName: currentDevice.name,
                    ip: null,
                    action: 'no-route',
                    detail: `宛先 ${dstIp} へのルートなし`
                });
                break;
            }

            // Check if destination is directly connected
            if (bestRoute.nextHop === 'Connected') {
                // Check if the destination IP exists on a device
                const dstInfo = findDeviceByIp(dstIp);
                if (dstInfo) {
                    result.hops.push({
                        deviceId: dstInfo.device.id,
                        deviceName: dstInfo.device.name,
                        ip: dstIp,
                        action: 'destination',
                        detail: '宛先到達'
                    });
                    result.success = true;
                } else {
                    result.hops.push({
                        deviceId: null,
                        deviceName: dstIp,
                        ip: dstIp,
                        action: 'destination',
                        detail: '宛先到達 (不明ホスト)'
                    });
                    result.success = true;
                }
                break;
            }

            // Find next-hop device
            const nhInfo = findDeviceByIp(bestRoute.nextHop);
            if (!nhInfo) {
                result.error = `ネクストホップ ${bestRoute.nextHop} に対応するデバイスが見つかりません`;
                break;
            }

            // Check if destination is the next-hop device itself
            const dstOnNh = nhInfo.device.interfaces.find(i => i.ip === dstIp);

            result.hops.push({
                deviceId: nhInfo.device.id,
                deviceName: nhInfo.device.name,
                ip: bestRoute.nextHop,
                action: 'forward',
                detail: `via ${bestRoute.nextHop} (${bestRoute.destination})`,
                route: bestRoute
            });

            if (dstOnNh) {
                // Destination reached on the next-hop device
                // But first check ACL on that device
                const nhAclResult = checkAcl(nhInfo.device, srcIp, dstIp, protocol, dstPort);
                if (!nhAclResult.allowed) {
                    result.hops.push({
                        deviceId: nhInfo.device.id,
                        deviceName: nhInfo.device.name,
                        ip: dstIp,
                        action: 'denied',
                        detail: `ACL "${nhAclResult.aclName}" によりDeny`,
                        aclRule: nhAclResult.matchedRule
                    });
                    result.droppedAt = nhInfo.device.id;
                    break;
                }

                result.success = true;
                // Update the last hop to be destination
                result.hops[result.hops.length - 1].action = 'destination';
                result.hops[result.hops.length - 1].detail = '宛先到達';
                break;
            }

            currentDevice = nhInfo.device;
        }

        if (hopCount >= maxHops && !result.success) {
            result.error = `最大ホップ数 (${maxHops}) を超過しました`;
        }

        return result;
    }

    /**
     * 経路計算結果からトポロジ上のパス（ノードIDペアのリスト）を生成
     * @param {object} traceResult - calculateRoute の結果
     * @returns {Array} [{ from, to, action }]
     */
    function buildPathSegments(traceResult) {
        const segments = [];
        const hops = traceResult.hops;

        for (let i = 0; i < hops.length - 1; i++) {
            const fromId = hops[i].deviceId;
            const toId = hops[i + 1].deviceId;
            if (fromId && toId) {
                segments.push({
                    from: fromId,
                    to: toId,
                    action: hops[i + 1].action
                });
            }
        }

        return segments;
    }

    /**
     * シミュレーション停止
     */
    function stop() {
        isRunning = false;
        if (animationTimer) {
            cancelAnimationFrame(animationTimer);
            animationTimer = null;
        }
        // Clean up SVG elements
        const svg = d3.select('#topology-svg');
        svg.selectAll('.trace-particle').remove();
        svg.selectAll('.trace-path-highlight').remove();
        svg.selectAll('.trace-drop-effect').remove();
    }

    /**
     * パーティクルアニメーション実行
     * @param {Array} pathSegments - buildPathSegments の結果
     * @param {object} traceResult - calculateRoute の結果
     * @param {Function} onComplete - 完了コールバック
     */
    function animate(pathSegments, traceResult, onComplete) {
        stop(); // Clean previous
        isRunning = true;

        const g = d3.select('#topology-svg .topology-group');
        if (!g.node()) return;

        // Create trace overlay group
        const traceGroup = g.append('g').attr('class', 'trace-overlay');

        // Get node positions from the simulation
        const nodePositions = {};
        g.selectAll('.node-group').each(function(d) {
            nodePositions[d.id] = { x: d.x, y: d.y };
        });

        // Build the animation path coordinates
        const pathCoords = [];
        const hopDeviceIds = traceResult.hops.map(h => h.deviceId).filter(Boolean);

        // For each segment, find intermediate segment nodes that connect the two devices
        for (const seg of pathSegments) {
            const fromPos = nodePositions[seg.from];
            const toPos = nodePositions[seg.to];
            if (fromPos && toPos) {
                // Check if there's a segment node between them
                const intermediateSegNode = findIntermediateSegmentNode(seg.from, seg.to, nodePositions);
                if (intermediateSegNode) {
                    pathCoords.push({
                        x1: fromPos.x, y1: fromPos.y,
                        x2: intermediateSegNode.x, y2: intermediateSegNode.y,
                        action: 'forward', deviceId: seg.from
                    });
                    pathCoords.push({
                        x1: intermediateSegNode.x, y1: intermediateSegNode.y,
                        x2: toPos.x, y2: toPos.y,
                        action: seg.action, deviceId: seg.to
                    });
                } else {
                    pathCoords.push({
                        x1: fromPos.x, y1: fromPos.y,
                        x2: toPos.x, y2: toPos.y,
                        action: seg.action, deviceId: seg.to
                    });
                }
            }
        }

        if (pathCoords.length === 0) {
            isRunning = false;
            if (onComplete) onComplete();
            return;
        }

        // Draw path line highlight
        pathCoords.forEach(coord => {
            traceGroup.append('line')
                .attr('class', 'trace-path-highlight')
                .attr('x1', coord.x1).attr('y1', coord.y1)
                .attr('x2', coord.x2).attr('y2', coord.y2);
        });

        // Animate particle along path
        const particle = traceGroup.append('circle')
            .attr('class', 'trace-particle')
            .attr('r', 6)
            .attr('cx', pathCoords[0].x1)
            .attr('cy', pathCoords[0].y1);

        // Particle glow
        const particleGlow = traceGroup.append('circle')
            .attr('class', 'trace-particle-glow')
            .attr('r', 14)
            .attr('cx', pathCoords[0].x1)
            .attr('cy', pathCoords[0].y1);

        let segIndex = 0;
        const segDuration = 800; // ms per segment

        function animateSegment() {
            if (!isRunning || segIndex >= pathCoords.length) {
                if (isRunning && onComplete) onComplete();
                isRunning = false;
                return;
            }

            const coord = pathCoords[segIndex];
            const isDrop = coord.action === 'denied';

            particle.transition()
                .duration(segDuration)
                .ease(d3.easeLinear)
                .attr('cx', coord.x2)
                .attr('cy', coord.y2)
                .on('end', () => {
                    if (isDrop) {
                        // Drop effect - particle explodes red
                        showDropEffect(traceGroup, coord.x2, coord.y2);
                        particle.remove();
                        particleGlow.remove();
                        isRunning = false;
                        if (onComplete) onComplete();
                    } else {
                        segIndex++;
                        animateSegment();
                    }
                });

            particleGlow.transition()
                .duration(segDuration)
                .ease(d3.easeLinear)
                .attr('cx', coord.x2)
                .attr('cy', coord.y2);
        }

        animateSegment();
    }

    /**
     * 2つのデバイス間にある中間セグメントノードを探す
     */
    function findIntermediateSegmentNode(fromId, toId, nodePositions) {
        // Check edges to find a shared segment node
        const g = d3.select('#topology-svg .topology-group');
        let segNodeId = null;

        g.selectAll('.edge-line').each(function(d) {
            const srcId = typeof d.source === 'object' ? d.source.id : d.source;
            const tgtId = typeof d.target === 'object' ? d.target.id : d.target;

            // Look for segment nodes connected to both devices
            if (srcId === fromId && tgtId.startsWith('seg-')) {
                // Check if this segment is also connected to toId
                g.selectAll('.edge-line').each(function(d2) {
                    const src2 = typeof d2.source === 'object' ? d2.source.id : d2.source;
                    const tgt2 = typeof d2.target === 'object' ? d2.target.id : d2.target;
                    if ((src2 === toId && tgt2 === tgtId) || (tgt2 === toId && src2 === tgtId)) {
                        segNodeId = tgtId;
                    }
                });
            } else if (tgtId === fromId && srcId.startsWith('seg-')) {
                g.selectAll('.edge-line').each(function(d2) {
                    const src2 = typeof d2.source === 'object' ? d2.source.id : d2.source;
                    const tgt2 = typeof d2.target === 'object' ? d2.target.id : d2.target;
                    if ((src2 === toId && tgt2 === srcId) || (tgt2 === toId && src2 === srcId)) {
                        segNodeId = srcId;
                    }
                });
            }
        });

        if (segNodeId && nodePositions[segNodeId]) {
            return nodePositions[segNodeId];
        }
        return null;
    }

    /**
     * パケットドロップのエフェクト表示
     */
    function showDropEffect(container, x, y) {
        const numParticles = 8;
        for (let i = 0; i < numParticles; i++) {
            const angle = (Math.PI * 2 * i) / numParticles;
            const dist = 30 + Math.random() * 20;

            container.append('circle')
                .attr('class', 'trace-drop-particle')
                .attr('cx', x)
                .attr('cy', y)
                .attr('r', 4)
                .transition()
                .duration(600)
                .ease(d3.easeExpOut)
                .attr('cx', x + Math.cos(angle) * dist)
                .attr('cy', y + Math.sin(angle) * dist)
                .attr('r', 1)
                .style('opacity', 0)
                .remove();
        }

        // Central flash
        container.append('circle')
            .attr('class', 'trace-drop-flash')
            .attr('cx', x)
            .attr('cy', y)
            .attr('r', 8)
            .transition()
            .duration(400)
            .attr('r', 30)
            .style('opacity', 0)
            .remove();

        // "X" mark
        container.append('text')
            .attr('class', 'trace-drop-text')
            .attr('x', x)
            .attr('y', y + 4)
            .text('✕')
            .transition()
            .delay(200)
            .duration(2000)
            .style('opacity', 0.5);
    }

    /**
     * 完全なシミュレーションを実行
     */
    function run(srcIp, dstIp, protocol, dstPort, onResult) {
        // Calculate route
        const traceResult = calculateRoute(srcIp, dstIp, protocol || 'icmp', dstPort || '-');

        // Build path segments
        const pathSegments = buildPathSegments(traceResult);

        // Report results
        if (onResult) onResult(traceResult);

        // Animate if there's a path
        if (pathSegments.length > 0) {
            // Small delay to let the UI update
            setTimeout(() => {
                animate(pathSegments, traceResult, () => {
                    // Animation complete - could replay
                });
            }, 300);
        }

        return traceResult;
    }

    return {
        init,
        getDeviceList,
        getIpList,
        calculateRoute,
        buildPathSegments,
        animate,
        run,
        stop
    };
})();
