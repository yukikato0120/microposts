// MindMap Editor - SVG-based interactive mind map
(function() {
  'use strict';

  if (!document.getElementById('mindmap-svg')) return;

  // ── State ──────────────────────────────────────────────────────────────────
  var nodes = [];
  var selectedId = null;
  var editingId = null;
  var scale = 1.0;
  var panX = 0, panY = 0;
  var isPanning = false;
  var panStartX, panStartY, panStartOffX, panStartOffY;
  var isDraggingNode = false;
  var dragNodeId = null;
  var dragOffX = 0, dragOffY = 0;
  var nodeIdCounter = 0;
  var saveTimer = null;
  var autoSaveDelay = 1500;

  // ── DOM refs ───────────────────────────────────────────────────────────────
  var svg         = document.getElementById('mindmap-svg');
  var rootG       = document.getElementById('mindmap-root-g');
  var canvasWrap  = document.getElementById('mindmap-canvas-wrap');
  var popup       = document.getElementById('node-edit-popup');
  var editInput   = document.getElementById('node-edit-input');
  var saveStatus  = document.getElementById('save-status');
  var titleDisplay = document.getElementById('mindmap-title-display');

  // ── Init ───────────────────────────────────────────────────────────────────
  function init() {
    loadNodes(window.INITIAL_NODES || []);
    if (nodes.length === 0) {
      addNode(null, 'メインテーマ', 0, 0, '#4a90d9');
    }
    centerView();
    render();
    bindEvents();
  }

  function loadNodes(data) {
    nodes = [];
    nodeIdCounter = 0;
    data.forEach(function(n) {
      nodes.push({
        id: n.id,
        text: n.text || 'ノード',
        x: n.x || 0,
        y: n.y || 0,
        parent_id: n.parent_id || null,
        color: n.color || '#4a90d9'
      });
      // Track highest numeric id
      var num = parseInt(n.id, 10);
      if (!isNaN(num) && num > nodeIdCounter) nodeIdCounter = num;
    });
    if (nodes.length > 0 && nodes[0].id === 'root') nodeIdCounter = 1000;
  }

  function genId() {
    nodeIdCounter++;
    return String(nodeIdCounter);
  }

  function addNode(parentId, text, x, y, color) {
    var id = (nodes.length === 0) ? 'root' : genId();
    var node = { id: id, text: text || 'ノード', x: x || 0, y: y || 0, parent_id: parentId, color: color || '#4a90d9' };
    nodes.push(node);
    return node;
  }

  function getNode(id) {
    for (var i = 0; i < nodes.length; i++) {
      if (nodes[i].id === id) return nodes[i];
    }
    return null;
  }

  function getChildren(parentId) {
    return nodes.filter(function(n) { return n.parent_id === parentId; });
  }

  function deleteNodeAndDescendants(id) {
    var toDelete = [id];
    var i = 0;
    while (i < toDelete.length) {
      var pid = toDelete[i];
      nodes.forEach(function(n) { if (n.parent_id === pid) toDelete.push(n.id); });
      i++;
    }
    nodes = nodes.filter(function(n) { return toDelete.indexOf(n.id) === -1; });
  }

  // ── Auto layout for new child nodes ───────────────────────────────────────
  function calcNewChildPosition(parentId) {
    var parent = getNode(parentId);
    if (!parent) return { x: 200, y: 0 };
    var children = getChildren(parentId);
    var offsetX = 220;
    var offsetY = 70;
    var idx = children.length;
    var totalH = (children.length) * offsetY;
    var startY = parent.y - totalH / 2;
    return { x: parent.x + offsetX, y: startY + idx * offsetY };
  }

  function calcNewSiblingPosition(siblingId) {
    var sibling = getNode(siblingId);
    if (!sibling) return { x: 0, y: 100 };
    return { x: sibling.x, y: sibling.y + 80 };
  }

  // ── Render ─────────────────────────────────────────────────────────────────
  function render() {
    while (rootG.firstChild) rootG.removeChild(rootG.firstChild);
    rootG.setAttribute('transform', 'translate(' + panX + ',' + panY + ') scale(' + scale + ')');

    // Draw edges first
    nodes.forEach(function(node) {
      if (!node.parent_id) return;
      var parent = getNode(node.parent_id);
      if (!parent) return;
      drawEdge(parent, node);
    });

    // Draw nodes
    nodes.forEach(function(node) {
      drawNode(node);
    });
  }

  function nodeWidth(node) {
    return Math.max(120, node.text.length * 12 + 30);
  }

  var NODE_HEIGHT = 40;

  function drawEdge(from, to) {
    var fw = nodeWidth(from);
    var tw = nodeWidth(to);
    var x1 = from.x + fw / 2;
    var y1 = from.y;
    var x2 = to.x - tw / 2;
    var y2 = to.y;
    var mx = (x1 + x2) / 2;

    var path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    var d = 'M ' + x1 + ' ' + y1 + ' C ' + mx + ' ' + y1 + ', ' + mx + ' ' + y2 + ', ' + x2 + ' ' + y2;
    path.setAttribute('d', d);
    path.setAttribute('stroke', from.color || '#aaa');
    path.setAttribute('stroke-width', '2');
    path.setAttribute('fill', 'none');
    path.setAttribute('opacity', '0.6');
    rootG.appendChild(path);
  }

  function drawNode(node) {
    var w = nodeWidth(node);
    var h = NODE_HEIGHT;
    var isSelected = (node.id === selectedId);
    var isRoot = (!node.parent_id);

    var g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    g.setAttribute('class', 'mindmap-node');
    g.setAttribute('data-id', node.id);
    g.setAttribute('transform', 'translate(' + (node.x - w / 2) + ',' + (node.y - h / 2) + ')');
    g.style.cursor = 'pointer';

    // Shadow/glow for selected
    var rect = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
    rect.setAttribute('width', w);
    rect.setAttribute('height', h);
    rect.setAttribute('rx', isRoot ? '20' : '10');
    rect.setAttribute('ry', isRoot ? '20' : '10');
    rect.setAttribute('fill', node.color || '#4a90d9');
    rect.setAttribute('filter', 'url(#shadow)');
    if (isSelected) {
      rect.setAttribute('stroke', '#fff');
      rect.setAttribute('stroke-width', '2.5');
    }
    if (isRoot) {
      rect.setAttribute('filter', 'url(#shadow)');
    }
    g.appendChild(rect);

    // Text
    var text = document.createElementNS('http://www.w3.org/2000/svg', 'text');
    text.setAttribute('x', w / 2);
    text.setAttribute('y', h / 2);
    text.setAttribute('text-anchor', 'middle');
    text.setAttribute('dominant-baseline', 'central');
    text.setAttribute('fill', '#fff');
    text.setAttribute('font-size', isRoot ? '15' : '13');
    text.setAttribute('font-weight', isRoot ? 'bold' : 'normal');
    text.setAttribute('font-family', 'sans-serif');
    text.setAttribute('pointer-events', 'none');
    text.textContent = node.text;
    g.appendChild(text);

    // Events
    g.addEventListener('mousedown', function(e) { onNodeMouseDown(e, node.id); });
    g.addEventListener('dblclick', function(e) { e.stopPropagation(); openEditPopup(node.id, e); });

    rootG.appendChild(g);
  }

  // ── Viewport helpers ───────────────────────────────────────────────────────
  function centerView() {
    var rect = canvasWrap.getBoundingClientRect();
    var cx = rect.width / 2;
    var cy = rect.height / 2;
    panX = cx;
    panY = cy;
  }

  function svgPoint(clientX, clientY) {
    var rect = svg.getBoundingClientRect();
    return {
      x: (clientX - rect.left - panX) / scale,
      y: (clientY - rect.top - panY) / scale
    };
  }

  // ── Events ─────────────────────────────────────────────────────────────────
  function bindEvents() {
    // Toolbar buttons
    document.getElementById('btn-add-child').addEventListener('click', addChildToSelected);
    document.getElementById('btn-add-sibling').addEventListener('click', addSiblingToSelected);
    document.getElementById('btn-delete-node').addEventListener('click', deleteSelected);
    document.getElementById('btn-zoom-in').addEventListener('click', function() { zoom(0.15); });
    document.getElementById('btn-zoom-out').addEventListener('click', function() { zoom(-0.15); });
    document.getElementById('btn-zoom-reset').addEventListener('click', function() { scale = 1.0; render(); });
    document.getElementById('btn-save').addEventListener('click', saveNow);
    document.getElementById('btn-rename').addEventListener('click', renameMap);

    // Node edit popup
    document.getElementById('node-edit-ok').addEventListener('click', commitEdit);
    document.getElementById('node-edit-cancel').addEventListener('click', cancelEdit);
    editInput.addEventListener('keydown', function(e) {
      if (e.key === 'Enter') { e.preventDefault(); commitEdit(); }
      if (e.key === 'Escape') { cancelEdit(); }
    });
    document.querySelectorAll('.color-dot').forEach(function(dot) {
      dot.addEventListener('click', function() {
        document.querySelectorAll('.color-dot').forEach(function(d) { d.classList.remove('active'); });
        dot.classList.add('active');
      });
    });

    // Canvas pan & click
    svg.addEventListener('mousedown', onSvgMouseDown);
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    svg.addEventListener('wheel', onWheel, { passive: false });
    svg.addEventListener('dblclick', onSvgDblClick);
    svg.addEventListener('click', function(e) {
      if (e.target === svg || e.target === rootG) {
        selectedId = null;
        render();
        closeEditPopup();
      }
    });

    // Keyboard shortcuts
    document.addEventListener('keydown', onKeyDown);
  }

  function onNodeMouseDown(e, id) {
    e.stopPropagation();
    selectedId = id;
    render();

    isDraggingNode = true;
    dragNodeId = id;
    var node = getNode(id);
    var pt = svgPoint(e.clientX, e.clientY);
    dragOffX = pt.x - node.x;
    dragOffY = pt.y - node.y;
  }

  function onSvgMouseDown(e) {
    if (e.target === svg || e.target === rootG) {
      isPanning = true;
      panStartX = e.clientX;
      panStartY = e.clientY;
      panStartOffX = panX;
      panStartOffY = panY;
    }
  }

  function onMouseMove(e) {
    if (isDraggingNode && dragNodeId) {
      var pt = svgPoint(e.clientX, e.clientY);
      var node = getNode(dragNodeId);
      if (node) {
        node.x = pt.x - dragOffX;
        node.y = pt.y - dragOffY;
        render();
        scheduleAutoSave();
      }
    } else if (isPanning) {
      panX = panStartOffX + (e.clientX - panStartX);
      panY = panStartOffY + (e.clientY - panStartY);
      render();
    }
  }

  function onMouseUp() {
    isDraggingNode = false;
    dragNodeId = null;
    isPanning = false;
  }

  function onWheel(e) {
    e.preventDefault();
    var delta = e.deltaY > 0 ? -0.1 : 0.1;
    zoom(delta);
  }

  function onSvgDblClick(e) {
    if (e.target === svg || e.target === rootG) {
      var pt = svgPoint(e.clientX, e.clientY);
      var parent = selectedId || (nodes.length > 0 ? nodes[0].id : null);
      var node = addNode(parent, '新ノード', pt.x, pt.y, '#4a90d9');
      selectedId = node.id;
      render();
      scheduleAutoSave();
    }
  }

  function onKeyDown(e) {
    if (e.target === editInput) return;
    if (popup.style.display !== 'none') return;

    if (e.key === 'Tab') { e.preventDefault(); addChildToSelected(); }
    if (e.key === 'Enter') { e.preventDefault(); addSiblingToSelected(); }
    if (e.key === 'Delete' || e.key === 'Backspace') {
      if (document.activeElement.tagName !== 'INPUT') { deleteSelected(); }
    }
    if (e.key === 'F2') { if (selectedId) openEditPopupById(selectedId); }
  }

  function zoom(delta) {
    scale = Math.min(3.0, Math.max(0.2, scale + delta));
    document.getElementById('btn-zoom-reset').textContent = Math.round(scale * 100) + '%';
    render();
  }

  // ── Node operations ────────────────────────────────────────────────────────
  function addChildToSelected() {
    var parentId = selectedId || (nodes.length > 0 ? nodes[0].id : null);
    if (!parentId) return;
    var pos = calcNewChildPosition(parentId);
    var parent = getNode(parentId);
    var color = parent ? parent.color : '#4a90d9';
    var node = addNode(parentId, '新ノード', pos.x, pos.y, color);
    selectedId = node.id;
    render();
    openEditPopupById(node.id);
    scheduleAutoSave();
  }

  function addSiblingToSelected() {
    if (!selectedId) { addChildToSelected(); return; }
    var sibling = getNode(selectedId);
    if (!sibling || !sibling.parent_id) { addChildToSelected(); return; }
    var pos = calcNewSiblingPosition(selectedId);
    var node = addNode(sibling.parent_id, '新ノード', pos.x, pos.y, sibling.color);
    selectedId = node.id;
    render();
    openEditPopupById(node.id);
    scheduleAutoSave();
  }

  function deleteSelected() {
    if (!selectedId) return;
    var node = getNode(selectedId);
    if (!node) return;
    if (!node.parent_id) {
      alert('ルートノードは削除できません。');
      return;
    }
    deleteNodeAndDescendants(selectedId);
    selectedId = null;
    render();
    scheduleAutoSave();
  }

  // ── Edit popup ─────────────────────────────────────────────────────────────
  function openEditPopupById(id) {
    var node = getNode(id);
    if (!node) return;
    editingId = id;

    // Position near node in screen coords
    var w = nodeWidth(node);
    var rect = svg.getBoundingClientRect();
    var screenX = rect.left + (node.x - w / 2) * scale + panX;
    var screenY = rect.top + (node.y - NODE_HEIGHT / 2) * scale + panY;
    var canvasRect = canvasWrap.getBoundingClientRect();

    var popupLeft = screenX - canvasRect.left;
    var popupTop = screenY - canvasRect.top + NODE_HEIGHT * scale + 10;
    popupLeft = Math.max(10, Math.min(popupLeft, canvasRect.width - 260));
    popupTop = Math.max(10, Math.min(popupTop, canvasRect.height - 130));

    popup.style.left = popupLeft + 'px';
    popup.style.top = popupTop + 'px';
    popup.style.display = 'block';

    editInput.value = node.text;

    // Set active color dot
    document.querySelectorAll('.color-dot').forEach(function(d) {
      d.classList.toggle('active', d.dataset.color === node.color);
    });

    editInput.focus();
    editInput.select();
  }

  function openEditPopup(id, e) {
    openEditPopupById(id);
  }

  function commitEdit() {
    if (!editingId) return;
    var node = getNode(editingId);
    if (!node) return;
    var newText = editInput.value.trim();
    if (newText) node.text = newText;

    // Apply selected color
    var activeDot = document.querySelector('.color-dot.active');
    if (activeDot) node.color = activeDot.dataset.color;

    closeEditPopup();
    render();
    scheduleAutoSave();
  }

  function cancelEdit() {
    closeEditPopup();
  }

  function closeEditPopup() {
    popup.style.display = 'none';
    editingId = null;
  }

  // ── Save ───────────────────────────────────────────────────────────────────
  function scheduleAutoSave() {
    clearTimeout(saveTimer);
    saveStatus.textContent = '編集中...';
    saveTimer = setTimeout(saveNow, autoSaveDelay);
  }

  function saveNow() {
    clearTimeout(saveTimer);
    saveStatus.textContent = '保存中...';

    var xhr = new XMLHttpRequest();
    xhr.open('PATCH', window.MINDMAP_UPDATE_URL, true);
    xhr.setRequestHeader('Content-Type', 'application/json');
    xhr.setRequestHeader('X-CSRF-Token', window.CSRF_TOKEN);
    xhr.setRequestHeader('Accept', 'application/json');
    xhr.onload = function() {
      if (xhr.status === 200) {
        var res = JSON.parse(xhr.responseText);
        saveStatus.textContent = '保存済み ' + (res.updated_at || '');
      } else {
        saveStatus.textContent = '保存に失敗しました';
      }
    };
    xhr.onerror = function() {
      saveStatus.textContent = '保存エラー';
    };
    xhr.send(JSON.stringify({
      mind_map: {
        nodes_data: JSON.stringify(nodes)
      }
    }));
  }

  function renameMap() {
    var newTitle = prompt('新しいタイトル:', titleDisplay.textContent);
    if (newTitle && newTitle.trim()) {
      titleDisplay.textContent = newTitle.trim();
      var xhr = new XMLHttpRequest();
      xhr.open('PATCH', window.MINDMAP_UPDATE_URL, true);
      xhr.setRequestHeader('Content-Type', 'application/json');
      xhr.setRequestHeader('X-CSRF-Token', window.CSRF_TOKEN);
      xhr.setRequestHeader('Accept', 'application/json');
      xhr.send(JSON.stringify({
        mind_map: { title: newTitle.trim() }
      }));
    }
  }

  // ── Start ──────────────────────────────────────────────────────────────────
  document.addEventListener('DOMContentLoaded', init);
  if (document.readyState === 'complete' || document.readyState === 'interactive') {
    init();
  }
})();
