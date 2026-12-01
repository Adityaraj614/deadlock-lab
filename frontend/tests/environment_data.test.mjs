import test from 'node:test';
import assert from 'node:assert/strict';
import { addGroup, addObject, createEnvironment, removeGroup, removeObject, serializeEnvironment, validateEnvironment } from '../js/drone-lab/environment/environment-data.js';

test('environment data remains serializable and independent of meshes', () => {
    const environment = createEnvironment({ name: 'Test site' });
    const object = addObject(environment, 'no-fly-zone');
    assert.equal(environment.ground.width, 100);
    assert.equal(environment.restrictedZones[0], object.id);
    assert.equal(validateEnvironment(JSON.parse(serializeEnvironment(environment))), true);
    assert.equal('mesh' in object, false);
});

test('objects can be removed from all category indexes', () => {
    const environment = createEnvironment();
    const object = addObject(environment, 'spawn-point');
    assert.equal(removeObject(environment, object.id), true);
    assert.equal(environment.objects.length, 0);
    assert.equal(environment.spawnPoints.length, 0);
});

test('groups preserve membership and validate through serialization', () => {
    const environment = createEnvironment();
    const first = addObject(environment, 'building');
    const second = addObject(environment, 'box-obstacle');
    const group = addGroup(environment, [first.id, second.id], { name: 'Operations block' });
    assert.equal(group.objectIds.length, 2);
    assert.equal(validateEnvironment(JSON.parse(serializeEnvironment(environment))), true);
    assert.equal(removeGroup(environment, group.id), true);
    assert.equal(environment.objects.length, 2);
});

test('environment validation rejects duplicate object and group IDs', () => {
    const environment = createEnvironment();
    const first = addObject(environment, 'building');
    const second = addObject(environment, 'box-obstacle');
    const group = addGroup(environment, [first.id, second.id]);
    const serialized = JSON.parse(serializeEnvironment(environment));
    serialized.objects[1].id = serialized.objects[0].id;
    assert.equal(validateEnvironment(serialized), false);
    const valid = JSON.parse(serializeEnvironment(environment));
    valid.groups.push({ ...group, objectIds: [first.id, second.id] });
    valid.groups[1].id = valid.groups[0].id;
    assert.equal(validateEnvironment(valid), false);
});
