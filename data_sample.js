/**
 * ネットワーク可視化ツール用 データ定義ファイル (IP管理台帳兼用)
 * * HTMLからは <script src="sample_data.js"></script> のように読み込み、
 * グローバル変数 `networkData` としてアクセスします。
 */

const networkData = {
    // ==========================================
    // 1. 全体のIP管理方針・マスター設定 (案1に相当)
    // ==========================================
    policies: {
        locations: {
            "DC1": "メインデータセンター",
            "BranchA": "A営業所"
        },
        segmentTypes: {
            "Management": { color: "#cccccc" }, // 管理系はグレー
            "Server": { color: "#4287f5" }, // サーバー系は青
            "Transit": { color: "#f5a742" }  // 渡り（Transit）はオレンジ
        }
    },

    // ==========================================
    // 2. VLAN・セグメントごとのIP管理台帳 (案2, 案3に相当)
    // ==========================================
    // ※このリストを可視化ツールが読み込んで「丸」や「長方形」を描画します。
    segments: [
        {
            vlanId: 10,
            network: "10.0.10.0/24",
            name: "Server-Segment-A",
            type: "Server",     // policies.segmentTypes とリンク
            location: "DC1",
            description: "社内向けWebサーバー群",
            gateway: "10.0.10.254"
        },
        {
            vlanId: 99,
            network: "192.168.0.0/29", // 渡りの大きなセグメント（長方形として描画）
            name: "Core-Transit",
            type: "Transit",
            location: "DC1",
            description: "コアルーター間渡りセグメント"
        },
        {
            vlanId: null, // P2Pの場合はVLANなし
            network: "10.255.255.0/30", // スラ30（線として描画）
            name: "RT01-RT02-P2P",
            type: "Transit",
            location: "DC1",
            description: "ルーティング用P2P"
        }
    ],

    // ==========================================
    // 3. 機器情報とIPアドレスの割り当て状態
    // ==========================================
    // ※ここで「どの機器が、どのセグメントの、どのIPを持っているか」を管理します。
    devices: [
        {
            id: "RT01",
            type: "Router", // アイコンの判別に利用
            name: "Core-Router-01",
            location: "DC1",
            interfaces: [
                { name: "GigabitEthernet0/1", ip: "192.168.0.1", vlanId: 99 },
                { name: "GigabitEthernet0/2", ip: "10.255.255.1", vlanId: null }
            ],
            // Phase 3 向けのルーティングテーブル（簡略版）
            routes: [
                { destination: "0.0.0.0/0", nextHop: "192.168.0.2" },
                { destination: "10.0.10.0/24", nextHop: "Connected" }
            ]
        },
        {
            id: "SW01",
            type: "L3Switch",
            name: "Aggregation-SW-01",
            location: "DC1",
            interfaces: [
                { name: "Vlan10", ip: "10.0.10.254", vlanId: 10 },
                { name: "Vlan99", ip: "192.168.0.2", vlanId: 99 }
            ]
        }
    ],

    // ==========================================
    // 4. L2の物理的/論理的な結線 (Topology)
    // ==========================================
    // ※L3のIPのつながりだけでなく、物理線やトランクリンクも表現する場合
    links: [
        { source: "RT01", target: "SW01", type: "Trunk", speed: "10Gbps" }
    ]
};