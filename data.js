/**
 * ネットワーク可視化ツール用 データ定義ファイル (IP管理台帳兼用)
 * HTMLからは <script src="data.js"></script> のように読み込み、
 * グローバル変数 `networkData` としてアクセスします。
 */

const networkData = {
    // ==========================================
    // 1. 全体のIP管理方針・マスター設定
    // ==========================================
    policies: {
        locations: {
            "DC1": "メインデータセンター",
            "BranchA": "A営業所"
        },
        segmentTypes: {
            "Management": { color: "#8b95a5" },
            "Server": { color: "#4287f5" },
            "Transit": { color: "#f5a742" },
            "User": { color: "#42c990" }
        }
    },

    // ==========================================
    // 1.5. L3論理グループ定義
    // ==========================================
    l3Groups: [
        {
            id: "vrf-main",
            name: "VRF-Main",
            type: "VRF",
            color: "#3b82f6",
            description: "メインVRF - 社内ネットワーク",
            members: ["RT01", "SW01", "SW02", "SV01"]
        },
        {
            id: "dmz-zone",
            name: "DMZ Zone",
            type: "Zone",
            color: "#ef4444",
            description: "外部接続ゾーン",
            members: ["FW01"]
        }
    ],

    // ==========================================
    // 2. VLAN・セグメントごとのIP管理台帳
    // ==========================================
    segments: [
        {
            vlanId: 10,
            network: "10.0.10.0/24",
            name: "Server-Segment-A",
            type: "Server",
            location: "DC1",
            description: "社内向けWebサーバー群",
            gateway: "10.0.10.254"
        },
        {
            vlanId: 20,
            network: "10.0.20.0/24",
            name: "User-Segment-A",
            type: "User",
            location: "DC1",
            description: "社内ユーザー端末",
            gateway: "10.0.20.254"
        },
        {
            vlanId: 99,
            network: "192.168.0.0/29",
            name: "Core-Transit",
            type: "Transit",
            location: "DC1",
            description: "コアルーター間渡りセグメント"
        },
        {
            vlanId: null,
            network: "10.255.255.0/30",
            name: "RT01-FW01-P2P",
            type: "Transit",
            location: "DC1",
            description: "ルーティング用P2P"
        },
        {
            vlanId: 100,
            network: "172.16.0.0/24",
            name: "Mgmt-Segment",
            type: "Management",
            location: "DC1",
            description: "管理用セグメント",
            gateway: "172.16.0.254"
        }
    ],

    // ==========================================
    // 3. 機器情報とIPアドレスの割り当て状態
    // ==========================================
    devices: [
        {
            id: "RT01",
            type: "Router",
            name: "Core-Router-01",
            location: "DC1",
            interfaces: [
                { name: "GigabitEthernet0/0", ip: "192.168.0.1", vlanId: 99 },
                { name: "GigabitEthernet0/1", ip: "10.255.255.1", vlanId: null },
                { name: "GigabitEthernet0/2", ip: "172.16.0.1", vlanId: 100 }
            ],
            routes: [
                { destination: "0.0.0.0/0", nextHop: "10.255.255.2" },
                { destination: "10.0.10.0/24", nextHop: "192.168.0.2" },
                { destination: "10.0.20.0/24", nextHop: "192.168.0.3" }
            ]
        },
        {
            id: "FW01",
            type: "Firewall",
            name: "Core-Firewall-01",
            location: "DC1",
            interfaces: [
                { name: "eth0", ip: "10.255.255.2", vlanId: null },
                { name: "eth1", ip: "203.0.113.1", vlanId: null }
            ],
            routes: [
                { destination: "0.0.0.0/0", nextHop: "203.0.113.254" },
                { destination: "10.0.0.0/8", nextHop: "10.255.255.1" }
            ],
            acl: [
                {
                    name: "OUTSIDE-IN",
                    direction: "inbound",
                    interface: "eth1",
                    rules: [
                        { seq: 10, action: "permit", protocol: "tcp", src: "any", dst: "10.0.10.10/32", dstPort: "443", description: "HTTPS to Web Server" },
                        { seq: 20, action: "permit", protocol: "tcp", src: "any", dst: "10.0.10.10/32", dstPort: "80", description: "HTTP to Web Server" },
                        { seq: 30, action: "permit", protocol: "icmp", src: "any", dst: "any", dstPort: "-", description: "Allow ICMP" },
                        { seq: 100, action: "deny", protocol: "ip", src: "any", dst: "any", dstPort: "-", description: "Deny all other" }
                    ]
                },
                {
                    name: "INSIDE-OUT",
                    direction: "outbound",
                    interface: "eth0",
                    rules: [
                        { seq: 10, action: "permit", protocol: "ip", src: "10.0.0.0/8", dst: "any", dstPort: "-", description: "Allow internal to outside" },
                        { seq: 100, action: "deny", protocol: "ip", src: "any", dst: "any", dstPort: "-", description: "Deny all other" }
                    ]
                }
            ]
        },
        {
            id: "SW01",
            type: "L3Switch",
            name: "Aggregation-SW-01",
            location: "DC1",
            interfaces: [
                { name: "Vlan10", ip: "10.0.10.254", vlanId: 10 },
                { name: "Vlan99", ip: "192.168.0.2", vlanId: 99 },
                { name: "Vlan100", ip: "172.16.0.2", vlanId: 100 }
            ],
            routes: [
                { destination: "0.0.0.0/0", nextHop: "192.168.0.1" }
            ]
        },
        {
            id: "SW02",
            type: "L3Switch",
            name: "Aggregation-SW-02",
            location: "DC1",
            interfaces: [
                { name: "Vlan20", ip: "10.0.20.254", vlanId: 20 },
                { name: "Vlan99", ip: "192.168.0.3", vlanId: 99 },
                { name: "Vlan100", ip: "172.16.0.3", vlanId: 100 }
            ],
            routes: [
                { destination: "0.0.0.0/0", nextHop: "192.168.0.1" }
            ]
        },
        {
            id: "SV01",
            type: "Server",
            name: "Web-Server-01",
            location: "DC1",
            interfaces: [
                { name: "eth0", ip: "10.0.10.10", vlanId: 10 }
            ],
            routes: [
                { destination: "0.0.0.0/0", nextHop: "10.0.10.254" }
            ]
        }
    ],

    // ==========================================
    // 4. L2の物理的/論理的な結線 (Topology)
    // ==========================================
    links: [
        { source: "RT01", target: "SW01", type: "Trunk", speed: "10Gbps" },
        { source: "RT01", target: "SW02", type: "Trunk", speed: "10Gbps" },
        { source: "RT01", target: "FW01", type: "P2P", speed: "1Gbps" },
        { source: "SW01", target: "SW02", type: "Trunk", speed: "10Gbps" },
        { source: "SW01", target: "SV01", type: "Access", speed: "1Gbps" }
    ]
};
