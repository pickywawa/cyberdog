"""python3 test/db-lab/kube-fixtures.py: writes the demo cluster of the lab: test/db-lab/seed/kube/<kind>.json (kubectl get -o json), with __AGO_<n>__
placeholders for creation dates, replaced by the lab's kubectl script with the date n minutes ago."""
import json, os

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'seed', 'kube')
os.makedirs(OUT, exist_ok=True)


def meta(name, ns, ago, owner=None, labels=None):
    m = {'name': name, 'namespace': ns, 'creationTimestamp': f'__AGO_{ago}__'}
    if owner:
        m['ownerReferences'] = [{'kind': owner[0], 'name': owner[1]}]
    if labels:
        m['labels'] = labels
    return m


def pod(name, ns, image, node, ago, owner, restarts=0, crash=False, ip='10.42.0.10', containers=None):
    containers = containers or [(name.rsplit('-', 2)[0], image)]
    statuses = []
    for c, _ in containers:
        if crash:
            statuses.append({'name': c, 'ready': False, 'restartCount': restarts,
                             'state': {'waiting': {'reason': 'CrashLoopBackOff'}},
                             'lastState': {'terminated': {'reason': 'Error', 'exitCode': 1}}})
        else:
            statuses.append({'name': c, 'ready': True, 'restartCount': restarts,
                             'state': {'running': {'startedAt': f'__AGO_{ago}__'}}})
    return {
        'kind': 'Pod', 'metadata': meta(name, ns, ago, owner),
        'spec': {'nodeName': node, 'containers': [{'name': c, 'image': i} for c, i in containers]},
        'status': {'phase': 'Running', 'podIP': ip, 'containerStatuses': statuses},
    }


PODS = [
    pod('storefront-7d9f8c6b5-2xkqp', 'shop', 'ghcr.io/acme/storefront:2.14.1', 'lab-node-1', 2880, ('ReplicaSet', 'storefront-7d9f8c6b5'), ip='10.42.0.21'),
    pod('storefront-7d9f8c6b5-9mzlw', 'shop', 'ghcr.io/acme/storefront:2.14.1', 'lab-node-2', 2880, ('ReplicaSet', 'storefront-7d9f8c6b5'), ip='10.42.1.17'),
    pod('checkout-5c8b7d9f4-hq7rt', 'shop', 'ghcr.io/acme/checkout:1.8.0', 'lab-node-1', 95, ('ReplicaSet', 'checkout-5c8b7d9f4'), restarts=14, crash=True, ip='10.42.0.33'),
    pod('payments-api-0', 'shop', 'ghcr.io/acme/payments:3.2.4', 'lab-node-2', 10080, ('StatefulSet', 'payments-api'), restarts=1, ip='10.42.1.9'),
    pod('orders-db-0', 'shop', 'postgres:16-alpine', 'lab-node-1', 20160, ('StatefulSet', 'orders-db'), ip='10.42.0.8'),
    pod('redis-cache-6f5d4c8b7-ttx2n', 'shop', 'redis:7-alpine', 'lab-node-2', 20160, ('ReplicaSet', 'redis-cache-6f5d4c8b7'), ip='10.42.1.5'),
    pod('grafana-6b7c9d8f5-pl4vz', 'monitoring', 'grafana/grafana:11.3.0', 'lab-node-1', 43200, ('ReplicaSet', 'grafana-6b7c9d8f5'), ip='10.42.0.40'),
    pod('prometheus-0', 'monitoring', 'prom/prometheus:v2.55.0', 'lab-node-2', 43200, ('StatefulSet', 'prometheus'), ip='10.42.1.41'),
    pod('node-exporter-8kzq2', 'monitoring', 'prom/node-exporter:v1.8.2', 'lab-node-1', 43200, ('DaemonSet', 'node-exporter'), ip='192.168.50.11'),
    pod('node-exporter-w5n7c', 'monitoring', 'prom/node-exporter:v1.8.2', 'lab-node-2', 43200, ('DaemonSet', 'node-exporter'), ip='192.168.50.12'),
    pod('coredns-7b98449c4-5rdjk', 'kube-system', 'rancher/mirrored-coredns-coredns:1.11.3', 'lab-node-1', 86400, ('ReplicaSet', 'coredns-7b98449c4'), ip='10.42.0.2'),
    pod('traefik-d7c9c5778-zr8bn', 'kube-system', 'rancher/mirrored-library-traefik:3.1.6', 'lab-node-1', 86400, ('ReplicaSet', 'traefik-d7c9c5778'), ip='10.42.0.4'),
    pod('metrics-server-5985cbc9d7-qm2v8', 'kube-system', 'rancher/mirrored-metrics-server:v0.7.2', 'lab-node-2', 86400, ('ReplicaSet', 'metrics-server-5985cbc9d7'), ip='10.42.1.3'),
]

TOP = {
    'storefront-7d9f8c6b5-2xkqp': ('38m', '142Mi'), 'storefront-7d9f8c6b5-9mzlw': ('41m', '139Mi'),
    'checkout-5c8b7d9f4-hq7rt': ('0m', '12Mi'), 'payments-api-0': ('64m', '310Mi'), 'orders-db-0': ('22m', '418Mi'),
    'redis-cache-6f5d4c8b7-ttx2n': ('6m', '24Mi'), 'grafana-6b7c9d8f5-pl4vz': ('9m', '96Mi'),
    'prometheus-0': ('118m', '702Mi'), 'node-exporter-8kzq2': ('3m', '18Mi'), 'node-exporter-w5n7c': ('3m', '17Mi'),
    'coredns-7b98449c4-5rdjk': ('4m', '21Mi'), 'traefik-d7c9c5778-zr8bn': ('7m', '48Mi'),
    'metrics-server-5985cbc9d7-qm2v8': ('8m', '31Mi'),
}


def workload(kind, name, ns, image, desired, ready, ago):
    item = {'kind': kind, 'metadata': meta(name, ns, ago),
            'spec': {'template': {'spec': {'containers': [{'name': name, 'image': image}]}}},
            'status': {}}
    if kind == 'DaemonSet':
        item['status'] = {'desiredNumberScheduled': desired, 'numberReady': ready, 'updatedNumberScheduled': desired}
    else:
        item['spec']['replicas'] = desired
        item['status'] = {'replicas': desired, 'readyReplicas': ready, 'updatedReplicas': desired}
    return item


WORKLOADS = [
    workload('Deployment', 'storefront', 'shop', 'ghcr.io/acme/storefront:2.14.1', 2, 2, 2880),
    workload('Deployment', 'checkout', 'shop', 'ghcr.io/acme/checkout:1.8.0', 1, 0, 95),
    workload('Deployment', 'redis-cache', 'shop', 'redis:7-alpine', 1, 1, 20160),
    workload('StatefulSet', 'payments-api', 'shop', 'ghcr.io/acme/payments:3.2.4', 1, 1, 10080),
    workload('StatefulSet', 'orders-db', 'shop', 'postgres:16-alpine', 1, 1, 20160),
    workload('Deployment', 'grafana', 'monitoring', 'grafana/grafana:11.3.0', 1, 1, 43200),
    workload('StatefulSet', 'prometheus', 'monitoring', 'prom/prometheus:v2.55.0', 1, 1, 43200),
    workload('DaemonSet', 'node-exporter', 'monitoring', 'prom/node-exporter:v1.8.2', 2, 2, 43200),
    workload('Deployment', 'coredns', 'kube-system', 'rancher/mirrored-coredns-coredns:1.11.3', 1, 1, 86400),
    workload('Deployment', 'traefik', 'kube-system', 'rancher/mirrored-library-traefik:3.1.6', 1, 1, 86400),
    workload('Deployment', 'metrics-server', 'kube-system', 'rancher/mirrored-metrics-server:v0.7.2', 1, 1, 86400),
]


def service(name, ns, kind, ip, ports, ago, external=None):
    item = {'kind': 'Service', 'metadata': meta(name, ns, ago),
            'spec': {'type': kind, 'clusterIP': ip,
                     'ports': [{'port': p, 'targetPort': t, 'protocol': 'TCP', **({'nodePort': n} if n else {})}
                               for p, t, n in ports]},
            'status': {}}
    if external:
        item['status'] = {'loadBalancer': {'ingress': [{'ip': external}]}}
    return item


SERVICES = [
    service('storefront', 'shop', 'ClusterIP', '10.43.12.80', [(80, 8080, None)], 2880),
    service('checkout', 'shop', 'ClusterIP', '10.43.40.11', [(80, 8080, None)], 95),
    service('payments-api', 'shop', 'ClusterIP', '10.43.77.3', [(443, 8443, None)], 10080),
    service('orders-db', 'shop', 'ClusterIP', '10.43.5.20', [(5432, 5432, None)], 20160),
    service('redis-cache', 'shop', 'ClusterIP', '10.43.5.31', [(6379, 6379, None)], 20160),
    service('grafana', 'monitoring', 'NodePort', '10.43.90.14', [(3000, 3000, 30300)], 43200),
    service('prometheus', 'monitoring', 'ClusterIP', '10.43.90.20', [(9090, 9090, None)], 43200),
    service('traefik', 'kube-system', 'LoadBalancer', '10.43.0.10', [(80, 8000, 31080), (443, 8443, 31443)], 86400, external='192.168.50.11'),
    service('kube-dns', 'kube-system', 'ClusterIP', '10.43.0.10', [(53, 53, None)], 86400),
]


def ingress(name, ns, host, paths, ago, tls=True):
    return {'kind': 'Ingress', 'metadata': meta(name, ns, ago),
            'spec': {'ingressClassName': 'traefik',
                     **({'tls': [{'hosts': [host], 'secretName': name + '-tls'}]} if tls else {}),
                     'rules': [{'host': host, 'http': {'paths': [
                         {'path': p, 'pathType': 'Prefix',
                          'backend': {'service': {'name': s, 'port': {'number': port}}}} for p, s, port in paths]}}]},
            'status': {'loadBalancer': {'ingress': [{'ip': '192.168.50.11'}]}}}


INGRESSES = [
    ingress('shop', 'shop', 'shop.acme.test', [('/', 'storefront', 80), ('/checkout', 'checkout', 80)], 2880),
    ingress('payments', 'shop', 'pay.acme.test', [('/', 'payments-api', 443)], 10080),
    ingress('grafana', 'monitoring', 'grafana.acme.test', [('/', 'grafana', 3000)], 43200),
]


def node(name, ip, roles, cpu, mem, ago):
    return {'kind': 'Node',
            'metadata': {'name': name, 'creationTimestamp': f'__AGO_{ago}__',
                         'labels': {f'node-role.kubernetes.io/{r}': 'true' for r in roles}},
            'spec': {},
            'status': {'conditions': [{'type': 'Ready', 'status': 'True'}, {'type': 'MemoryPressure', 'status': 'False'},
                                      {'type': 'DiskPressure', 'status': 'False'}],
                       'nodeInfo': {'kubeletVersion': 'v1.31.2+k3s1', 'osImage': 'Debian GNU/Linux 12 (bookworm)',
                                    'architecture': 'amd64'},
                       'capacity': {'cpu': cpu, 'memory': mem},
                       'addresses': [{'type': 'InternalIP', 'address': ip}, {'type': 'Hostname', 'address': name}]}}


NODES = [
    node('lab-node-1', '192.168.50.11', ['control-plane', 'master'], '4', '8137328Ki', 86400),
    node('lab-node-2', '192.168.50.12', [], '4', '8137328Ki', 86390),
]


def event(ns, kind, name, type_, reason, message, ago, count=1):
    return {'kind': 'Event', 'metadata': {'name': f'{name}.{reason.lower()}', 'namespace': ns,
                                          'creationTimestamp': f'__AGO_{ago}__'},
            'involvedObject': {'kind': kind, 'name': name, 'namespace': ns},
            'type': type_, 'reason': reason, 'message': message, 'count': count, 'lastTimestamp': f'__AGO_{ago}__'}


EVENTS = [
    event('shop', 'Pod', 'checkout-5c8b7d9f4-hq7rt', 'Warning', 'BackOff',
          'Back-off restarting failed container checkout in pod checkout-5c8b7d9f4-hq7rt', 1, 41),
    event('shop', 'Pod', 'checkout-5c8b7d9f4-hq7rt', 'Warning', 'Unhealthy',
          'Readiness probe failed: HTTP probe failed with statuscode: 503', 3, 12),
    event('shop', 'Deployment', 'checkout', 'Normal', 'ScalingReplicaSet',
          'Scaled up replica set checkout-5c8b7d9f4 to 1', 95),
    event('shop', 'Pod', 'storefront-7d9f8c6b5-9mzlw', 'Normal', 'Pulled',
          'Container image "ghcr.io/acme/storefront:2.14.1" already present on machine', 2880),
    event('monitoring', 'Pod', 'prometheus-0', 'Normal', 'Started', 'Started container prometheus', 43200),
]

LISTS = {
    'pods': PODS, 'deployments,statefulsets,daemonsets': WORKLOADS, 'services': SERVICES,
    'ingresses': INGRESSES, 'nodes': NODES, 'events': EVENTS,
}
for kinds, items in LISTS.items():
    name = kinds.split(',')[0]
    json.dump({'apiVersion': 'v1', 'kind': 'List', 'items': items}, open(f'{OUT}/{name}.json', 'w'), indent=1)

with open(f'{OUT}/top.txt', 'w') as f:
    for p in PODS:
        cpu, mem = TOP[p['metadata']['name']]
        f.write(f"{p['metadata']['namespace']} {p['metadata']['name']} {cpu} {mem}\n")
# one file per namespace too: the lab's kubectl has no JSON tool to filter with
for kinds, items in LISTS.items():
    name = kinds.split(',')[0]
    for ns in {i['metadata'].get('namespace') for i in items} - {None}:
        chosen = [i for i in items if i['metadata'].get('namespace') == ns]
        json.dump({'apiVersion': 'v1', 'kind': 'List', 'items': chosen}, open(f'{OUT}/{name}.{ns}.json', 'w'), indent=1)
print('wrote', sorted(os.listdir(OUT)))
