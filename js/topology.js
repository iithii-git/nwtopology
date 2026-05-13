/**
 * ネットワーク可視化ツール - トポロジビュー
 * D3.js フォースレイアウトによるネットワーク図の描画
 */

const TopologyView = (() => {
    let svg, g, simulation;
    let nodes = [], edges = [];
    let nodeElements, edgeElements, labelElements, sublabelElements;
    let hullGroup, hullLabelGroup;
    let zoom;
    let selectedNodeId = null;
    let width, height;
    let networkDataRef = null;

    // --- Device Icon SVG Paths ---
    const DEVICE_ICONS = {
        Router: {
            // Router icon: circle with cross arrows
            path: 'M0,-12 A12,12 0 1,1 0,12 A12,12 0 1,1 0,-12 Z M-8,0 L8,0 M0,-8 L0,8 M-6,-2 L-8,0 L-6,2 M6,-2 L8,0 L6,2 M-2,-6 L0,-8 L2,-6 M-2,6 L0,8 L2,6',
            size: 24
        },
        L3Switch: {
            // Switch icon: rectangle with arrows
            path: 'M-12,-8 L12,-8 L12,8 L-12,8 Z M-7,-3 L3,-3 M-3,3 L7,3 M1,-5 L3,-3 L1,-1 M-1,1 L-3,3 L-1,5',
            size: 24
        },
        Firewall: {
            // Firewall icon: brick wall
            path: 'M-12,-10 L12,-10 L12,10 L-12,10 Z M-12,-3 L12,-3 M-12,4 L12,4 M-4,-10 L-4,-3 M5,-10 L5,-3 M0,-3 L0,4 M-7,-3 L-7,4 M7,-3 L7,4 M-4,4 L-4,10 M5,4 L5,10',
            size: 24
        },
        Server: {
            // Server icon: stacked rectangles
            path: 'M-10,-12 L10,-12 L10,-4 L-10,-4 Z M-10,-4 L10,-4 L10,4 L-10,4 Z M-10,4 L10,4 L10,12 L-10,12 Z M-6,-9 L-4,-9 M-6,-1 L-4,-1 M-6,7 L-4,7 M6,-9 A1,1 0 1,1 6,-8.99 M6,-1 A1,1 0 1,1 6,-0.99 M6,7 A1,1 0 1,1 6,7.01',
            size: 24
        },
        L2Switch: {
            path: 'M-12,-8 L12,-8 L12,8 L-12,8 Z M-7,0 L7,0',
            size: 24
        }
    };

    /**
     * 初期化
     * @param {string} containerId - SVG要素のID
     * @param {object} data - networkData
     */
    function init(containerId, data) {
        networkDataRef = data;
        svg = d3.select(`#${containerId}`);
        const container = svg.node().parentElement;
        width = container.clientWidth;
        height = container.clientHeight;

        svg.attr('viewBox', null);

        // Build topology data
        const topology = Utils.buildTopology(data);
        nodes = topology.nodes;
        edges = topology.edges;

        // Setup zoom behavior
        zoom = d3.zoom()
            .scaleExtent([0.1, 4])
            .on('zoom', (event) => {
                g.attr('transform', event.transform);
            });

        svg.call(zoom);

        // Main group for zoom/pan
        g = svg.append('g').attr('class', 'topology-group');

        // Create arrow markers for edges
        const defs = svg.append('defs');

        // Glow filter
        const glowFilter = defs.append('filter')
            .attr('id', 'glow')
            .attr('x', '-50%').attr('y', '-50%')
            .attr('width', '200%').attr('height', '200%');
        glowFilter.append('feGaussianBlur')
            .attr('stdDeviation', '3')
            .attr('result', 'coloredBlur');
        const feMerge = glowFilter.append('feMerge');
        feMerge.append('feMergeNode').attr('in', 'coloredBlur');
        feMerge.append('feMergeNode').attr('in', 'SourceGraphic');

        // --- L3 Group Hull Layer (behind edges and nodes) ---
        hullGroup = g.append('g').attr('class', 'l3-hulls');
        hullLabelGroup = g.append('g').attr('class', 'l3-hull-labels');

        // Draw edges
        edgeElements = g.append('g')
            .attr('class', 'edges')
            .selectAll('line')
            .data(edges)
            .join('line')
            .attr('class', d => `edge-line ${d.edgeType === 'p2p' ? 'p2p' : ''}`)
            .attr('data-source', d => d.source)
            .attr('data-target', d => d.target);

        // Draw nodes
        nodeElements = g.append('g')
            .attr('class', 'nodes')
            .selectAll('g')
            .data(nodes)
            .join('g')
            .attr('class', 'node-group')
            .attr('data-id', d => d.id)
            .call(d3.drag()
                .on('start', dragStarted)
                .on('drag', dragged)
                .on('end', dragEnded)
            )
            .on('click', (event, d) => {
                event.stopPropagation();
                selectNode(d);
            })
            .on('mouseenter', (event, d) => showTooltip(event, d))
            .on('mousemove', (event, d) => moveTooltip(event))
            .on('mouseleave', () => hideTooltip());

        // Draw shapes based on node type
        nodeElements.each(function(d) {
            const el = d3.select(this);

            if (d.nodeType === 'device') {
                drawDeviceNode(el, d);
            } else if (d.nodeType === 'transit-segment') {
                drawTransitSegment(el, d);
            } else {
                drawSegmentNode(el, d);
            }
        });

        // Labels
        labelElements = nodeElements.append('text')
            .attr('class', 'node-label')
            .attr('dy', d => d.nodeType === 'device' ? 28 : (d.nodeType === 'transit-segment' ? 0 : 24))
            .text(d => d.label);

        sublabelElements = nodeElements.append('text')
            .attr('class', 'node-sublabel')
            .attr('dy', d => d.nodeType === 'device' ? 40 : (d.nodeType === 'transit-segment' ? 14 : 36))
            .text(d => {
                if (d.nodeType === 'device') {
                    return d.data.id;
                }
                return d.data.network || '';
            });

        // Setup force simulation
        simulation = d3.forceSimulation(nodes)
            .force('link', d3.forceLink(edges)
                .id(d => d.id)
                .distance(d => {
                    if (d.edgeType === 'p2p') return 100;
                    return 140;
                })
                .strength(0.6)
            )
            .force('charge', d3.forceManyBody()
                .strength(d => {
                    if (d.nodeType === 'device') return -500;
                    return -300;
                })
            )
            .force('center', d3.forceCenter(width / 2, height / 2))
            .force('collision', d3.forceCollide()
                .radius(d => {
                    if (d.nodeType === 'device') return 40;
                    if (d.nodeType === 'transit-segment') return 50;
                    return 35;
                })
            )
            .force('x', d3.forceX(width / 2).strength(0.03))
            .force('y', d3.forceY(height / 2).strength(0.03))
            .on('tick', ticked);

        // Click on background to deselect
        svg.on('click', () => {
            deselectAll();
        });

        // Fit view after simulation settles
        simulation.on('end', () => {
            fitView(true);
        });

        // Auto fit after a delay
        setTimeout(() => fitView(true), 2000);
    }

    function drawDeviceNode(el, d) {
        const icon = DEVICE_ICONS[d.deviceType] || DEVICE_ICONS.Server;
        const bgSize = 20;

        // Background circle with gradient feel
        el.append('circle')
            .attr('class', 'device-shape')
            .attr('r', bgSize)
            .attr('fill', d.color)
            .attr('fill-opacity', 0.15)
            .attr('stroke', d.color)
            .attr('stroke-opacity', 0.6);

        // Icon
        el.append('path')
            .attr('class', 'device-icon')
            .attr('d', icon.path)
            .attr('fill', 'none')
            .attr('stroke', d.color)
            .attr('stroke-width', 1.5)
            .attr('stroke-linecap', 'round')
            .attr('stroke-linejoin', 'round');
    }

    function drawSegmentNode(el, d) {
        el.append('circle')
            .attr('class', 'segment-circle')
            .attr('r', 18)
            .attr('fill', d.color)
            .attr('fill-opacity', 0.2);
    }

    function drawTransitSegment(el, d) {
        el.append('rect')
            .attr('class', 'segment-rect')
            .attr('x', -35)
            .attr('y', -18)
            .attr('width', 70)
            .attr('height', 36)
            .attr('fill', d.color)
            .attr('fill-opacity', 0.2);
    }

    // --- L3 Group Hull Drawing ---
    function updateHulls() {
        if (!networkDataRef || !networkDataRef.l3Groups) return;

        const hullData = [];

        networkDataRef.l3Groups.forEach(group => {
            // Collect positions of member device nodes
            const memberPositions = [];
            group.members.forEach(memberId => {
                const node = nodes.find(n => n.id === memberId);
                if (node && node.x !== undefined && node.y !== undefined) {
                    // Add multiple points around the node for better hull shape
                    const pad = 50;
                    memberPositions.push([node.x - pad, node.y - pad]);
                    memberPositions.push([node.x + pad, node.y - pad]);
                    memberPositions.push([node.x + pad, node.y + pad]);
                    memberPositions.push([node.x - pad, node.y + pad]);
                }
            });

            if (memberPositions.length >= 6) { // Need at least 3 nodes (3*4 = 12 points, but hull needs >= 3)
                const hull = d3.polygonHull(memberPositions);
                if (hull) {
                    hullData.push({
                        id: group.id,
                        name: group.name,
                        type: group.type,
                        color: group.color,
                        hull: hull,
                        centroid: d3.polygonCentroid(hull),
                        // Find topmost-leftmost point for label
                        labelPos: hull.reduce((best, p) => p[1] < best[1] ? p : best, hull[0])
                    });
                }
            } else if (memberPositions.length >= 4) {
                // Single node - draw a rounded rect
                const hull = d3.polygonHull(memberPositions);
                if (hull) {
                    hullData.push({
                        id: group.id,
                        name: group.name,
                        type: group.type,
                        color: group.color,
                        hull: hull,
                        centroid: d3.polygonCentroid(hull),
                        labelPos: hull.reduce((best, p) => p[1] < best[1] ? p : best, hull[0])
                    });
                }
            }
        });

        // Draw hulls
        const hulls = hullGroup.selectAll('.l3-hull')
            .data(hullData, d => d.id);

        hulls.enter()
            .append('path')
            .attr('class', 'l3-hull')
            .merge(hulls)
            .attr('d', d => {
                return roundedHullPath(d.hull, 20);
            })
            .attr('fill', d => d.color)
            .attr('stroke', d => d.color);

        hulls.exit().remove();

        // Draw hull labels
        const labels = hullLabelGroup.selectAll('.l3-hull-label')
            .data(hullData, d => d.id);

        const labelsEnter = labels.enter()
            .append('g')
            .attr('class', 'l3-hull-label');

        labelsEnter.append('rect').attr('class', 'l3-hull-label-bg');
        labelsEnter.append('text').attr('class', 'l3-hull-label-text');

        const labelsMerge = labelsEnter.merge(labels);

        labelsMerge.attr('transform', d => {
            return `translate(${d.labelPos[0]}, ${d.labelPos[1] - 12})`;
        });

        labelsMerge.select('.l3-hull-label-text')
            .text(d => `${d.type}: ${d.name}`)
            .attr('fill', d => d.color);

        labelsMerge.select('.l3-hull-label-bg')
            .each(function(d) {
                const textEl = d3.select(this.parentNode).select('.l3-hull-label-text').node();
                if (textEl) {
                    const bbox = textEl.getBBox();
                    d3.select(this)
                        .attr('x', bbox.x - 6)
                        .attr('y', bbox.y - 3)
                        .attr('width', bbox.width + 12)
                        .attr('height', bbox.height + 6)
                        .attr('rx', 4);
                }
            });

        labels.exit().remove();
    }

    /**
     * Generate a rounded hull path from hull points
     */
    function roundedHullPath(hull, padding) {
        if (!hull || hull.length < 3) return '';

        const line = d3.line().curve(d3.curveCatmullRomClosed.alpha(0.8));
        return line(hull);
    }

    function ticked() {
        edgeElements
            .attr('x1', d => d.source.x)
            .attr('y1', d => d.source.y)
            .attr('x2', d => d.target.x)
            .attr('y2', d => d.target.y);

        nodeElements
            .attr('transform', d => `translate(${d.x},${d.y})`);

        // Update L3 group hulls every tick
        updateHulls();
    }

    // --- Drag handlers ---
    function dragStarted(event, d) {
        if (!event.active) simulation.alphaTarget(0.3).restart();
        d.fx = d.x;
        d.fy = d.y;
    }

    function dragged(event, d) {
        d.fx = event.x;
        d.fy = event.y;
    }

    function dragEnded(event, d) {
        if (!event.active) simulation.alphaTarget(0);
        // Keep pinned (don't reset fx/fy)
    }

    // --- Selection ---
    function selectNode(d) {
        selectedNodeId = d.id;

        // Highlight selected node
        nodeElements
            .classed('selected', n => n.id === d.id)
            .classed('dimmed', n => {
                if (n.id === d.id) return false;
                // Check if connected
                return !isConnected(d.id, n.id);
            });

        edgeElements
            .classed('highlighted', e => {
                const srcId = typeof e.source === 'object' ? e.source.id : e.source;
                const tgtId = typeof e.target === 'object' ? e.target.id : e.target;
                return srcId === d.id || tgtId === d.id;
            })
            .classed('dimmed', e => {
                const srcId = typeof e.source === 'object' ? e.source.id : e.source;
                const tgtId = typeof e.target === 'object' ? e.target.id : e.target;
                return srcId !== d.id && tgtId !== d.id;
            });

        // Highlight routing next-hops if device has routes
        if (d.nodeType === 'device') {
            highlightRoutes(d);
        }

        // Show side panel
        App.showSidePanel(d);
    }

    /**
     * ルーティングテーブルに基づくネクストホップ経路のハイライト
     */
    function highlightRoutes(deviceNode) {
        if (!deviceNode.data.routes || deviceNode.data.routes.length === 0) return;
        if (!networkDataRef) return;

        // Find next-hop device IDs from routing table
        const nextHopDeviceIds = new Set();

        deviceNode.data.routes.forEach(route => {
            if (!route.nextHop || route.nextHop === 'Connected') return;

            // Find which device has this next-hop IP
            networkDataRef.devices.forEach(dev => {
                dev.interfaces.forEach(iface => {
                    if (iface.ip === route.nextHop) {
                        nextHopDeviceIds.add(dev.id);
                    }
                });
            });
        });

        if (nextHopDeviceIds.size === 0) return;

        // Highlight edges leading to next-hop devices (mark with route-highlight)
        edgeElements
            .classed('route-highlight', e => {
                const srcId = typeof e.source === 'object' ? e.source.id : e.source;
                const tgtId = typeof e.target === 'object' ? e.target.id : e.target;
                // Edge connects selected device to a next-hop device
                return (srcId === deviceNode.id && nextHopDeviceIds.has(tgtId)) ||
                       (tgtId === deviceNode.id && nextHopDeviceIds.has(srcId));
            });

        // Also un-dim the next-hop nodes
        nodeElements
            .classed('dimmed', n => {
                if (n.id === deviceNode.id) return false;
                if (isConnected(deviceNode.id, n.id)) return false;
                if (nextHopDeviceIds.has(n.id)) return false;
                return true;
            })
            .classed('route-target', n => nextHopDeviceIds.has(n.id));
    }

    function deselectAll() {
        selectedNodeId = null;
        nodeElements.classed('selected', false).classed('dimmed', false).classed('route-target', false);
        edgeElements.classed('highlighted', false).classed('dimmed', false).classed('route-highlight', false);
        App.hideSidePanel();
    }

    function isConnected(nodeId1, nodeId2) {
        return edges.some(e => {
            const srcId = typeof e.source === 'object' ? e.source.id : e.source;
            const tgtId = typeof e.target === 'object' ? e.target.id : e.target;
            return (srcId === nodeId1 && tgtId === nodeId2) ||
                   (srcId === nodeId2 && tgtId === nodeId1);
        });
    }

    // --- Tooltip ---
    function showTooltip(event, d) {
        const tooltip = document.getElementById('tooltip');
        let html = `<div class="tooltip__title">${d.label}</div>`;

        if (d.nodeType === 'device') {
            html += `<div class="tooltip__row"><span class="tooltip__key">タイプ:</span><span class="tooltip__value">${Utils.deviceTypeLabel(d.deviceType)}</span></div>`;
            html += `<div class="tooltip__row"><span class="tooltip__key">ID:</span><span class="tooltip__value">${d.data.id}</span></div>`;
            html += `<div class="tooltip__row"><span class="tooltip__key">ロケーション:</span><span class="tooltip__value">${d.data.location}</span></div>`;
            d.data.interfaces.forEach(iface => {
                html += `<div class="tooltip__row"><span class="tooltip__key">${iface.name}:</span><span class="tooltip__value">${iface.ip}</span></div>`;
            });
            // Show L3 group membership
            if (networkDataRef && networkDataRef.l3Groups) {
                networkDataRef.l3Groups.forEach(group => {
                    if (group.members.includes(d.data.id)) {
                        html += `<div class="tooltip__row"><span class="tooltip__key">${group.type}:</span><span class="tooltip__value">${group.name}</span></div>`;
                    }
                });
            }
        } else {
            html += `<div class="tooltip__row"><span class="tooltip__key">ネットワーク:</span><span class="tooltip__value">${d.data.network}</span></div>`;
            html += `<div class="tooltip__row"><span class="tooltip__key">タイプ:</span><span class="tooltip__value">${d.data.type}</span></div>`;
            if (d.data.vlanId !== null) {
                html += `<div class="tooltip__row"><span class="tooltip__key">VLAN:</span><span class="tooltip__value">${d.data.vlanId}</span></div>`;
            }
            if (d.data.description) {
                html += `<div class="tooltip__row"><span class="tooltip__key">説明:</span><span class="tooltip__value">${d.data.description}</span></div>`;
            }
        }

        tooltip.innerHTML = html;
        tooltip.classList.add('visible');
        moveTooltip(event);
    }

    function moveTooltip(event) {
        const tooltip = document.getElementById('tooltip');
        const x = event.clientX + 14;
        const y = event.clientY + 14;
        tooltip.style.left = x + 'px';
        tooltip.style.top = y + 'px';
    }

    function hideTooltip() {
        const tooltip = document.getElementById('tooltip');
        tooltip.classList.remove('visible');
    }

    // --- Zoom Controls ---
    function zoomIn() {
        svg.transition().duration(300).call(zoom.scaleBy, 1.5);
    }

    function zoomOut() {
        svg.transition().duration(300).call(zoom.scaleBy, 0.67);
    }

    function fitView(animate) {
        if (!nodes.length) return;

        const padding = 60;
        let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;

        nodes.forEach(n => {
            if (n.x !== undefined && n.y !== undefined) {
                minX = Math.min(minX, n.x);
                minY = Math.min(minY, n.y);
                maxX = Math.max(maxX, n.x);
                maxY = Math.max(maxY, n.y);
            }
        });

        if (!isFinite(minX)) return;

        const bboxWidth = maxX - minX + padding * 2;
        const bboxHeight = maxY - minY + padding * 2;
        const scale = Math.min(width / bboxWidth, height / bboxHeight, 1.5);
        const cx = (minX + maxX) / 2;
        const cy = (minY + maxY) / 2;

        const transform = d3.zoomIdentity
            .translate(width / 2, height / 2)
            .scale(scale)
            .translate(-cx, -cy);

        if (animate) {
            svg.transition().duration(750).call(zoom.transform, transform);
        } else {
            svg.call(zoom.transform, transform);
        }
    }

    /**
     * 特定ノードにフォーカス
     * @param {string} nodeId
     */
    function focusNode(nodeId) {
        const node = nodes.find(n => n.id === nodeId);
        if (!node || node.x === undefined) return;

        const transform = d3.zoomIdentity
            .translate(width / 2, height / 2)
            .scale(1.2)
            .translate(-node.x, -node.y);

        svg.transition().duration(750).call(zoom.transform, transform);
        selectNode(node);
    }

    /**
     * 外部からノードIDを指定して選択状態にする（フォーカスなし）
     * @param {string} nodeId
     */
    function selectNodeById(nodeId) {
        const node = nodes.find(n => n.id === nodeId);
        if (node) selectNode(node);
    }

    /**
     * 検索クエリにマッチするノードを返す
     * @param {string} query
     * @returns {Array}
     */
    function searchNodes(query) {
        if (!query) return [];
        const q = query.toLowerCase();
        return nodes.filter(n => {
            if (n.label.toLowerCase().includes(q)) return true;
            if (n.id.toLowerCase().includes(q)) return true;
            if (n.nodeType === 'device') {
                return n.data.interfaces.some(iface =>
                    iface.ip.includes(q) || iface.name.toLowerCase().includes(q)
                );
            }
            if (n.data.network && n.data.network.includes(q)) return true;
            if (n.data.vlanId !== null && n.data.vlanId !== undefined &&
                String(n.data.vlanId) === q) return true;
            return false;
        });
    }

    /**
     * ウィンドウリサイズ時の処理
     */
    function resize() {
        const container = svg.node().parentElement;
        width = container.clientWidth;
        height = container.clientHeight;
        simulation.force('center', d3.forceCenter(width / 2, height / 2));
        simulation.force('x', d3.forceX(width / 2).strength(0.03));
        simulation.force('y', d3.forceY(height / 2).strength(0.03));
    }

    return {
        init,
        zoomIn,
        zoomOut,
        fitView,
        focusNode,
        selectNodeById,
        searchNodes,
        resize,
        deselectAll
    };
})();
