function TPano(dobj) {
  //选取渲染对象的根dom
  let el = document.getElementById(dobj.el);
  var width = el.clientWidth;
  var height = el.clientHeight;

  let dom_rect = el.getBoundingClientRect();
  let scale = dobj.scale || { ww: 1, wh: 1 };

  // 切换位置信息
  let switch_before_positions = {};
  let isUserInteracting = false; // 是否用户交互中
  // 添加动画控制变量
  let currentAnimation = null;
  let isAnimating = false;
  let animationStartTime = 0;
  let targetGeoReference = null;

  // 气泡窗口相关变量
  let bubbleWindow = null; // 气泡窗口DOM元素
  let currentActiveBubble = null; // 当前激活的热点对象
  let popupComp = null;

  let hotspotLabels = []; // 杆塔编号标签集合

  //地理坐标原点（全景拍摄点）
  let geoOrigin = {
    longitude: 0,
    latitude: 0,
    altitude: 0,
  };

  //参数处理
  if (dobj.DeviceOrientationControls == null) {
    dobj.DeviceOrientationControls = false;
  }
  if (dobj.MouseController == null) {
    dobj.MouseController = true;
  }

  //指向点的图标
  let directionIcon = dobj.directionIcon;
  let d_map = new THREE.TextureLoader().load(directionIcon);

  // 优化的材质设置，防止热点被遮住
  let d_material = new THREE.SpriteMaterial({
    map: d_map,
    transparent: true,
    depthTest: false, // 禁用深度测试
    depthWrite: false, // 不写入深度缓冲区
    alphaTest: 0.1,
    blending: THREE.NormalBlending, // 使用正常混合模式
  });

  //初始化场景、相机、渲染器
  const scene = new THREE.Scene();
  let fov;
  if (el.clientWidth <= 700 || el.clientWidth < el.clientHeight) {
    //手机端视角
    fov = 90;
  } else {
    //pc端视角
    fov = 73.7; // 60 73.7
  }
  const camera = new THREE.PerspectiveCamera(fov, width / height, 0.1, 1000);
  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    alpha: true,
    // 添加以下设置
    depth: true,
    stencil: false,
    preserveDrawingBuffer: false,
  });
  renderer.setSize(width, height);
  renderer.setClearColor(0x272727, 1.0);
  renderer.setPixelRatio(window.devicePixelRatio);
  el.append(renderer.domElement);

  //生成全景图片3D对象
  const geometry = new THREE.SphereBufferGeometry(500, 60, 40);
  geometry.scale(-1, 1, 1);
  let mesh = new THREE.Mesh(geometry);
  scene.add(mesh);

  var texture = Array();
  let loadTextureLoaderCount = 0;
  loadTextureLoader(loadTextureLoaderCount);

  function loadTextureLoader(i) {
    if (dobj.photo[i].type == "VIDEO") {
      el.insertAdjacentHTML(
        "beforeend",
        '<video id="video-' +
          i +
          '" loop muted style="display: none;" crossOrigin="anonymous" playsinline ><source src="' +
          dobj.photo[i].url +
          '"></video>'
      );
      let videoId = "video-" + i;
      let videoDom = document.getElementById(videoId);
      videoDom.play();
      texture[i] = new THREE.VideoTexture(videoDom);
      setTimeout(() => {
        loadTextureLoaderEnd(dobj.photo[i]);
      }, 2000);
    } else {
      if (
        switch_before_positions?.longitude &&
        switch_before_positions?.latitude
      ) {
        //开始切换不同的纹理 - 开始飞行动画
        targetGeoReference = dobj.photo[i].geoReference;
        startFlyAnimation(targetGeoReference);
      }
      //加载纹理开始时间
      const loadStartTime = Date.now();
      texture[i] = new THREE.TextureLoader().load(
        dobj.photo[i].url,
        function () {
          //计算加载纹理时间
          const loadEndTime = Date.now();
          const loadTime = loadEndTime - loadStartTime;
          //如果加载时间不超过1秒，补足1秒
          if (loadTime < 1000) {
            setTimeout(() => {
              loadTextureLoaderEnd(dobj.photo[i]);
            }, 1000 - loadTime);
          } else {
            loadTextureLoaderEnd(dobj.photo[i]);
          }
        },
        function (e) {
          console.log(e);
        },
        function (err) {
          console.error("An error happened.");
        }
      );
    }
  }

  /**
   *@description: 加载纹理完成回调
   *@param:
   *@return: void
   *@author:  baorong
   *@Date: 2025-09-30 14:02:25
   */
  var loadTextureMsg;
  function loadTextureLoaderEnd(photo) {
    let i = loadTextureLoaderCount;
    const photo_name = photo.name;
    texture[i].panoName = photo_name;

    loadTextureMsg = {
      all: dobj.photo.length,
      loading: {
        id: i + 1,
        name: photo_name,
      },
      Leftover: dobj.photo.length - i - 1,
    };

    // 纹理加载完成时，完成飞行动画
    if (isAnimating && targetGeoReference) {
      completeFlyAnimation(photo.geoReference);
    }

    if (dobj.photoLoad != null) {
      dobj.photoLoad(loadTextureMsg);
    }
    if (loadTextureLoaderCount == 0) {
      switchPhotoN(0);
    }
    if (loadTextureLoaderCount < dobj.photo.length - 1) {
      loadTextureLoader(++loadTextureLoaderCount);
    }
  }

  function switchGo(i) {
    let photo = dobj.photo[i];
    //初始化中心经纬度
    geoOrigin.longitude = photo?.geoReference?.longitude || 0;
    geoOrigin.latitude = photo?.geoReference?.latitude || 0;
    geoOrigin.altitude = photo?.geoReference?.altitude || 0;

    let fov;
    if (el.clientWidth <= 700 || el.clientWidth < el.clientHeight) {
      try {
        fov = photo.fov.phone;
      } catch (error) {
        fov = null;
      }
    } else {
      try {
        fov = photo.fov.pc;
      } catch (error) {
        fov = null;
      }
    }
    if (fov != null) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    } else {
      if (el.clientWidth <= 700 || el.clientWidth < el.clientHeight) {
        fov = 90;
      } else {
        fov = 73.7; // 60
      }
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
    material = new THREE.MeshBasicMaterial({ map: texture[i] });
    mesh.material = material;
    // 在创建或更新mesh后添加旋转代码
    window.mesh = mesh;
    // 旋转90度，使前方为正北 (再根据大疆无人机实际拍摄的偏航角调整校正方向)
    const yaw = photo?.yaw || 0;
    mesh.rotation.y = (Math.PI / 180) * (90 - yaw);
    cleanHotspot();
    if (dobj.hotspot != null) {
      initHotspot(photo.details?.tower_id);
    }
    response = {
      status: "OK",
      msg: "切换成功",
    };
    if (dobj.onLoad != null) {
      dobj.onLoad(response);
    }
  }

  function switchPhotoN(i) {
    let response = {
      status: "ERROR",
      msg: "系统出错",
    };

    if (i < dobj.photo.length && i >= 0) {
      if (loadTextureMsg.all - loadTextureMsg.Leftover >= i + 1) {
        if (dobj.switchLoad != null) {
          dobj.switchLoad({
            loading: {
              id: i + 1,
              name: dobj.photo[i].name,
            },
            status: "end",
          });
        }
        switchGo(i);
      } else {
        if (dobj.switchLoad != null) {
          dobj.switchLoad({
            loading: {
              id: i + 1,
              name: dobj.photo[i].name,
            },
            status: "loading",
          });
        }
        setTimeout(switchPhotoN, 1000, i);
      }
    } else {
      response.msg = "无效的照片索引";
    }

    return response;
  }

  /**
   * 将地理坐标(经纬度,高度)转换为三维坐标(x,y,z)
   */
  function geoTo3D(
    longitude,
    latitude,
    altitude,
    originLon,
    originLat,
    originAlt
  ) {
    const R = 6371000; // 地球半径(米)

    // 将经纬度转换为弧度
    const lonRad = THREE.MathUtils.degToRad(longitude);
    const latRad = THREE.MathUtils.degToRad(latitude);
    const originLonRad = THREE.MathUtils.degToRad(originLon);
    const originLatRad = THREE.MathUtils.degToRad(originLat);

    // 计算相对于原点的偏移量
    const deltaLon = lonRad - originLonRad;
    const deltaLat = latRad - originLatRad;

    // 使用平面近似（适用于小范围）
    // 高度方向：y轴正方向（上）
    const x = deltaLon * R * Math.cos(originLatRad);
    const z = deltaLat * R;
    const y = altitude - originAlt;

    return new THREE.Vector3(x, y, z);
  }

  //生成热点
  let hotspotAnimate_count = 1;
  let hotspotAnimate_temp = Array();
  function initHotspot(tower_id) {
    // 获取当前照片对应的杆塔信息
    const current_tower = dobj.hotspot.find(
      (item) => item.details.id === tower_id
    ).details;
    // 清除旧的标签
    hotspotLabels.forEach((label) => {
      if (label.parentElement) {
        label.parentElement.removeChild(label);
      }
    });
    hotspotLabels = [];
    // 清除气泡窗口
    hideBubbleWindow();
    for (let j = 0; j < dobj.hotspot.length; j++) {
      const hotspotItem = dobj.hotspot[j];
      const { id, pre_tower_id } = hotspotItem.details;
      // 只初始化当前照片的热点
      if (id == tower_id) continue;
      // 只保留当前杆塔前后关联的杆塔热点
      if (
        id !== current_tower.pre_tower_id &&
        pre_tower_id !== current_tower.id
      )
        continue;

      let map = new THREE.TextureLoader().load(hotspotItem.imgUrl);

      // 优化的材质设置，防止热点被遮住
      let material = new THREE.SpriteMaterial({
        map: map,
        transparent: true,
        depthTest: false, // 禁用深度测试
        depthWrite: false, // 不写入深度缓冲区
        alphaTest: 0.1,
        blending: THREE.NormalBlending, // 使用正常混合模式
      });

      let sprite = new THREE.Sprite(material);

      // 处理地理坐标热点
      if (hotspotItem.geoReference) {
        const geoPos = hotspotItem.geoReference;
        const threeDPos = geoTo3D(
          geoPos.longitude,
          geoPos.latitude,
          geoPos.altitude,
          geoOrigin.longitude,
          geoOrigin.latitude,
          geoOrigin.altitude
        );
        // 补偿全景球的X轴翻转
        threeDPos.x = -threeDPos.x;

        // 将三维坐标投影到球面上，并增加向外偏移距离（从501增加到505）
        const direction = threeDPos.normalize();
        const spherePos = direction.multiplyScalar(505);

        sprite.position.copy(spherePos);
        hotspotItem.threePos = spherePos;
      }
      // 处理传统的三维坐标热点（向后兼容）
      else if (hotspotItem.position) {
        const position = hotspotItem.position;
        const direction = new THREE.Vector3(
          position.x,
          position.y,
          position.z
        ).normalize();

        // 沿着方向向量增加向外偏移距离（从0.91调整到0.95）
        sprite.position.set(
          position.x * 0.95,
          position.y * 0.95,
          position.z * 0.95
        );
        hotspotItem.threePos = position;
      }

      sprite.scale.set(30, 30, 1);
      sprite.renderOrder = 9999; // 增加渲染顺序优先级
      sprite.name = "hotspot";

      //绑定额外的属性
      sprite.details = hotspotItem.details;
      //绑定跳转属性
      sprite.jumpTo = hotspotItem.jumpTo ? true : false;
      scene.add(sprite);

      createTowerLabel(sprite, hotspotItem, j);

      //计算当前杆塔和目标杆塔的中心点坐标
      const { longitude, latitude } = current_tower;
      const { longitude: targetLongitude, latitude: targetLatitude } =
        hotspotItem.details;
      const centerX = (longitude + targetLongitude) / 2;
      const centerY = (latitude + targetLatitude) / 2;

      if (centerX && centerY) {
        let d_sprite = new THREE.Sprite(d_material);

        //计算当前杆塔和目标杆塔的偏移量，对d_sprite进行旋转
        const angle = Math.atan2(
          targetLongitude - longitude,
          targetLatitude - latitude
        );
        d_sprite.rotation.z = angle;

        const threeDPos = geoTo3D(
          centerX,
          centerY,
          10,
          geoOrigin.longitude,
          geoOrigin.latitude,
          geoOrigin.altitude
        );
        // 补偿全景球的X轴翻转
        threeDPos.x = -threeDPos.x;

        // 将三维坐标投影到球面上，并增加向外偏移距离（从501增加到505）
        const direction = threeDPos.normalize();
        const spherePos = direction.multiplyScalar(505);
        d_sprite.name = "direction_hotspot";
        d_sprite.position.copy(spherePos);
        d_sprite.scale.set(90, 90, 1);
        d_sprite.renderOrder = 9999; // 增加渲染顺序优先级
        scene.add(d_sprite);
      }
    }

    for (let i = 0; i < scene.children.length; i++) {
      if (scene.children[i].name == "hotspot") {
        hotspotAnimate_temp[i] = scene.children[i].position.y;
      }
    }
    // 创建热点连线
    // TODO: 拓扑连线换成小地图渲染，不再使用三维连线
    // createHotspotLines();
  }

  /**
   *@description: 开始相机飞行动画 - 向目标方向推进（修正方向问题）
   *@param: {Object} geoReference - 目标地理坐标
   *@return: void
   */
  function startFlyAnimation(geoReference) {
    // 停止当前正在进行的动画
    stopCurrentAnimation();

    const oldOrigin = { ...switch_before_positions };
    targetGeoReference = { ...geoReference };

    // 保存当前相机的朝向（方向向量）
    const cameraDirection = new THREE.Vector3();
    camera.getWorldDirection(cameraDirection);

    // 保存当前相机的up向量
    const cameraUp = camera.up.clone();

    // 计算目标位置相对于原点的三维坐标（仅用于确定方向）
    const targetPosition = geoTo3D(
      targetGeoReference.longitude,
      targetGeoReference.latitude,
      targetGeoReference.altitude,
      oldOrigin.longitude,
      oldOrigin.latitude,
      oldOrigin.altitude
    );

    // 计算从原点到目标位置的方向向量
    const directionToTarget = targetPosition.clone().normalize();

    // 关键修正：使用相反的方向（模拟上键效果，向前推进）
    let pushDirection = directionToTarget.clone().negate();
    // 某些配置导致z轴方向相反，需要修正
    pushDirection.z = -pushDirection.z;

    // 当前相机位置（原点）
    const startPosition = new THREE.Vector3(0, 0, 0);

    // 禁用用户交互直到动画完成
    const wasUserInteracting = isUserInteracting;
    isUserInteracting = true;
    isAnimating = true;
    animationStartTime = Date.now();

    // 推进参数
    const pushDistance = 500; // 推进距离（米）
    const animationDuration = 5000; // 固定5秒

    // 缓动函数 - 缓出，更适合推进效果
    function easeOutQuad(t) {
      return t * (2 - t);
    }

    // 动画函数 - 向目标方向推进（修正为向前推进）
    function animateCamera() {
      if (!isAnimating) {
        return;
      }

      const currentTime = Date.now();
      const elapsed = currentTime - animationStartTime;
      const progress = Math.min(elapsed / animationDuration, 1);

      // 使用缓出函数，让推进效果更明显
      const easeProgress = easeOutQuad(progress);

      // 计算当前帧的推进距离
      const currentDistance = pushDistance * easeProgress;

      // 沿着修正后的方向推进（向前推进）
      const currentPosition = pushDirection
        .clone()
        .multiplyScalar(currentDistance);

      // 更新相机位置
      camera.position.copy(currentPosition);

      // 关键：保持相机原有的朝向（向前看）
      const lookAtPoint = new THREE.Vector3()
        .copy(camera.position)
        .add(cameraDirection);

      camera.lookAt(lookAtPoint);
      camera.up.copy(cameraUp);

      // 继续动画
      if (progress < 1 && isAnimating) {
        currentAnimation = requestAnimationFrame(animateCamera);
      } else {
        // 动画自然结束
        finishAnimation(wasUserInteracting, targetGeoReference);
        console.log("向前推进动画完成，推进距离：" + pushDistance + "米");
      }
    }

    // 开始动画
    currentAnimation = requestAnimationFrame(animateCamera);
  }

  /**
   *@description: 完成飞行动画 - 在纹理加载完成时调用
   *@param: {Object} geoReference - 最终目标位置
   *@return: void
   */
  function completeFlyAnimation(geoReference) {
    if (!isAnimating) return;

    const oldOrigin = { ...switch_before_positions };
    const targetRef = geoReference || targetGeoReference;

    if (!targetRef) return;

    // 关键修正：将原点设置到目标位置
    geoOrigin.longitude = targetRef.longitude;
    geoOrigin.latitude = targetRef.latitude;
    geoOrigin.altitude = targetRef.altitude;

    // 将相机位置重置为原点（0,0,0），并恢复动画前的视角
    camera.position.set(0, 0, 0);

    // 恢复动画前的相机朝向
    const cameraDirection = new THREE.Vector3();
    camera.getWorldDirection(cameraDirection);
    const cameraUp = camera.up.clone();

    // 设置相机朝向为动画前的方向
    const lookAtPoint = new THREE.Vector3()
      .copy(camera.position)
      .add(cameraDirection);
    camera.lookAt(lookAtPoint);
    camera.up.copy(cameraUp);

    // 完成动画
    finishAnimation(isUserInteracting, targetRef);

    console.log("动画完成：原点已设置到目标位置，相机视角已恢复");
  }

  /**
   * 停止当前动画
   */
  function stopCurrentAnimation() {
    if (currentAnimation) {
      cancelAnimationFrame(currentAnimation);
      currentAnimation = null;
    }
    isAnimating = false;
    targetGeoReference = null;
  }

  /**
   * 完成动画的清理工作
   */
  function finishAnimation(wasUserInteracting, newPosition) {
    // 动画结束，恢复用户交互
    isUserInteracting = wasUserInteracting;
    isAnimating = false;
    currentAnimation = null;
    targetGeoReference = null;

    // 更新位置信息
    if (newPosition) {
      switch_before_positions = { ...newPosition };
    }
  }

  /**
   * 创建热点连线
   * 连接所有具有跳转关系的热点
   */
  let hotspotLines = []; // 存储连线对象

  function createHotspotLines() {
    // 清除旧的连线
    hotspotLines.forEach((line) => {
      scene.remove(line);
      if (line.geometry) line.geometry.dispose();
      if (line.material) line.material.dispose();
    });
    hotspotLines = [];

    // const hotspots = dobj.hotspot;

    // 获取所有热点sprite
    const hotspots = scene.children.filter((child) => child.name === "hotspot");

    if (hotspots.length < 2) {
      return; // 少于2个热点，无法连线
    }

    // 根据 img_id 排序热点（按场景顺序连接）
    const sortedHotspots = hotspots.slice().sort((a, b) => {
      const idA = a.details?.img_id || 0;
      const idB = b.details?.img_id || 0;
      return idA - idB;
    });

    // 创建连线材质
    const lineMaterial = new THREE.LineBasicMaterial({
      color: 0x00ff00, // 绿色
      linewidth: 2, // 线宽
      opacity: 0.6, // 透明度
      transparent: true,
      depthTest: false, // 不进行深度测试，始终显示
      depthWrite: false,
    });

    // 连接相邻的热点
    // for (let i = 0; i < hotspots.length - 1; i++) {
    //   if (!hotspots[i].threePos) continue;
    //   const pointsArray = [
    //     hotspots[i].threePos,
    //     hotspots[i + 1].threePos,
    //   ];
    //   console.log('pointsArray', pointsArray);

    //   const geometry = new THREE.BufferGeometry().setFromPoints(pointsArray);
    //   const line = new THREE.Line(geometry, lineMaterial);
    //   line.name = 'hotspot-line';

    //   scene.add(line);
    //   hotspotLines.push(line);
    // }

    // 连接相邻的热点
    for (let i = 0; i < sortedHotspots.length - 1; i++) {
      const pointsArray = [
        sortedHotspots[i].position.clone(),
        sortedHotspots[i + 1].position.clone(),
      ];

      const geometry = new THREE.BufferGeometry().setFromPoints(pointsArray);
      const line = new THREE.Line(geometry, lineMaterial);
      line.name = "hotspot-line";

      scene.add(line);
      hotspotLines.push(line);
    }
  }

  function createTowerLabel(sprite, hotspot, index) {
    const towerLabel = document.createElement("div");
    towerLabel.className = "tower-label";
    towerLabel.style.cssText = `
      position: absolute;
      background: rgba(255, 153, 0, 0.9);
      color: #fff;
      padding: 3px 8px;
      border-radius: 3px;
      font-size: 11px;
      font-weight: bold;
      pointer-events: none;
      white-space: nowrap;
      border: 1px solid #ff9900;
      box-shadow: 0 2px 4px rgba(0,0,0,0.3);
    `;

    const { origin_tower_no, tower_no } = hotspot.details;
    towerLabel.innerHTML = origin_tower_no || tower_no;

    el.appendChild(towerLabel);
    hotspotLabels.push(towerLabel);

    // 保存杆塔标签引用
    sprite.userData.towerLabel = towerLabel;
  }

  //清除热点
  function cleanHotspot() {
    let children = scene.children;
    for (let i = 0; i < children.length; i++) {
      if (["direction_hotspot", "hotspot"].includes(children[i].name)) {
        scene.children.splice(i, 1);
        i--;
      }
    }
  }

  //体感控制
  let devicecontrol;
  try {
    devicecontrol = new THREE.DeviceOrientationControls(camera);
  } catch (error) {
    devicecontrol = null;
  }

  //启动鼠标控制
  mouseController();
  //启动多点触控
  phoneController();

  //动画绑定

  function animate() {
    requestAnimationFrame(animate);

    //热点摆动
    for (let i = 0; i < scene.children.length; i++) {
      const child = scene.children[i];
      if (scene.children[i].name == "hotspot") {
        if (hotspotAnimate_count >= 400) {
          hotspotAnimate_count = 1;
          scene.children[i].position.y = hotspotAnimate_temp[i];
        }

        if (hotspotAnimate_count <= 200) {
          scene.children[i].position.y = scene.children[i].position.y + 0.04;
        } else {
          scene.children[i].position.y = scene.children[i].position.y - 0.04;
        }

        hotspotAnimate_count++;
      }
      // 更新杆塔编号标签（如果存在）
      if (child.userData.towerLabel) {
        const vector = child.position.clone();
        vector.project(camera);
        // 判断热点是否在相机前方（z < 1表示在视野内）
        const isInFront = vector.z < 1;
        const x = (vector.x * 0.5 + 0.5) * el.clientWidth;
        const y = (vector.y * -0.5 + 0.5) * el.clientHeight;
        if (isInFront) {
          child.userData.towerLabel.style.display = "block";
          child.userData.towerLabel.style.left = x + "px";
          // 杆塔标签显示在热点图标上方（向上偏移40像素）
          child.userData.towerLabel.style.top = y - 40 + "px";
          child.userData.towerLabel.style.transform = "translateX(-50%)";
        } else {
          // 不在视野内的热点，隐藏杆塔标签
          child.userData.towerLabel.style.display = "none";
        }
      }
    }
    updateBubblePosition();

    render();
  }
  animate();

  //镜头自由旋转
  let anglexoz = -90;
  var rotateAnimateController = dobj.rotateAnimateController;
  function rotateAnimate() {
    if (
      rotateAnimateController == true &&
      dobj.DeviceOrientationControls == false
    ) {
      anglexoz += 0.1;
      if (anglexoz > 360) {
        anglexoz = 0;
      }
      let x = Math.cos((anglexoz * Math.PI) / 180) * 500;
      let z = Math.sin((anglexoz * Math.PI) / 180) * 500;
      camera.lookAt(x, 0, z);
    }
  }
  setInterval(rotateAnimate, 1000 / 60);

  el.addEventListener("pointerdown", function () {
    if (dobj.MouseController) {
      rotateAnimateController = false;
    }
  });

  //手机端多点触控
  let mouseFovControllerSport = true;
  function phoneController() {
    let oldL = 0;
    let x1, x2, y1, y2, l;
    document.addEventListener(
      "touchstart",
      function (event) {
        if (!dobj.MouseController) {
          return;
        }
        if (event.touches.length == 2) {
          mouseFovControllerSport = false;
          x1 = event.touches[0].clientX;
          x2 = event.touches[1].clientX;
          y1 = event.touches[0].clientY;
          y2 = event.touches[1].clientY;
          oldL = Math.sqrt(
            Math.pow(Math.abs(x2 - x1), 2) + Math.pow(Math.abs(y2 - y1), 2)
          );
        } else {
          mouseFovControllerSport = true;
        }
      },
      false
    );
    document.addEventListener(
      "touchmove",
      function (event) {
        if (!dobj.MouseController) {
          return;
        }
        event.preventDefault();
        event.stopPropagation();
        if (event.touches.length == 2) {
          x1 = event.touches[0].clientX;
          x2 = event.touches[1].clientX;
          y1 = event.touches[0].clientY;
          y2 = event.touches[1].clientY;

          l = Math.sqrt(
            Math.pow(Math.abs(x2 - x1), 2) + Math.pow(Math.abs(y2 - y1), 2)
          );

          let lAdd = l - oldL;
          oldL = l;

          console.log(lAdd);
          const fov = camera.fov - lAdd * 0.3;
          camera.fov = THREE.MathUtils.clamp(fov, 10, 90);
          camera.updateProjectionMatrix();
        }
      },
      false
    );
  }

  /* 鼠标控制相关方法 ------ start */
  //封装鼠标控制
  function mouseController() {
    let onPointerDownMouseX = 0,
      onPointerDownMouseY = 0,
      lon = -90,
      onPointerDownLon = 0,
      lat = 0,
      onPointerDownLat = 0,
      phi = 0,
      theta = 0;

    const raycaster = new THREE.Raycaster();
    const mouse = new THREE.Vector2();
    function onMouseMove(event) {
      if (!dobj.MouseController) {
        return;
      }

      mouse.x =
        ((event.clientX - dom_rect.left) / scale.ww / el.clientWidth) * 2 - 1;
      mouse.y =
        -((event.clientY - dom_rect.top) / scale.wh / el.clientHeight) * 2 + 1;
      render();
    }

    let clientX, clientY;
    el.addEventListener("pointerdown", function (event) {
      if (!dobj.MouseController) {
        return;
      }
      clientX = event.clientX;
      clientY = event.clientY;
    });
    el.addEventListener("pointerup", function (event) {
      if (!dobj.MouseController) {
        return;
      }
      var distance = Math.sqrt(
        Math.pow(Math.abs(event.clientX - clientX), 2) +
          Math.pow(Math.abs(event.clientY - clientY), 2)
      );
      if (distance <= 10) {
        positionClick();
      }
    });

    function positionClick() {
      raycaster.setFromCamera(mouse, camera);
      const intersects = raycaster.intersectObjects(scene.children);
      const hotspotObj = intersects.find(
        (item) => item.object.name === "hotspot"
      );
      if (!hotspotObj) {
        // 如果点击了空白区域（没有点击热点），则隐藏气泡窗口
        hideBubbleWindow();
        return;
      }
      const { object } = hotspotObj;
      // // 如果点击的是已经显示气泡的热点，则关闭气泡
      if (currentActiveBubble === object) {
        hideBubbleWindow();
      } else {
        // 否则显示该热点的气泡
        currentActiveBubble = object;
        // showBubbleWindow(object);
      }
      if (object.jumpTo) {
        //点击的热点，判断是否有跳转
        if (dobj.onHotspotClick != null) {
          dobj.onHotspotClick(object.details);
        }
      }
    }

    el.style.touchAction = "none";
    el.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("wheel", onDocumentMouseWheel);

    lon = -1 * THREE.MathUtils.radToDeg(camera.rotation.y) - 90;
    lat = THREE.MathUtils.radToDeg(camera.rotation.x);

    function onPointerDown(event) {
      if (!dobj.MouseController) {
        return;
      }

      onMouseMove(event);
      if (event.isPrimary === false) return;
      isUserInteracting = true;

      onPointerDownMouseX = event.clientX;
      onPointerDownMouseY = event.clientY;

      onPointerDownLon = lon;
      onPointerDownLat = lat;

      document.addEventListener("pointermove", onPointerMove);
      document.addEventListener("pointerup", onPointerUp);
    }

    function onPointerMove(event) {
      if (!dobj.MouseController) {
        return;
      }
      if (event.isPrimary === false) return;
      let rate;
      if (el.clientWidth <= 700 || el.clientWidth < el.clientHeight) {
        rate = 0.4;
      } else {
        rate = 0.1;
      }

      if (mouseFovControllerSport) {
        lon = (onPointerDownMouseX - event.clientX) * rate + onPointerDownLon;
        lat = (event.clientY - onPointerDownMouseY) * rate + onPointerDownLat;
        update();
      }
    }

    function onPointerUp() {
      if (!dobj.MouseController) {
        return;
      }
      if (event.isPrimary === false) return;
      isUserInteracting = false;
      document.removeEventListener("pointermove", onPointerMove);
      document.removeEventListener("pointerup", onPointerUp);
    }

    function onDocumentMouseWheel(event) {
      if (!dobj.MouseController) {
        return;
      }
      const fov = camera.fov + event.deltaY * 0.05;
      camera.fov = THREE.MathUtils.clamp(fov, 10, 75);
      camera.updateProjectionMatrix();
    }

    function update() {
      if (isUserInteracting === false) {
      }
      lat = Math.max(-85, Math.min(85, lat));
      phi = THREE.MathUtils.degToRad(90 - lat);
      theta = THREE.MathUtils.degToRad(lon);
      const x = 500 * Math.sin(phi) * Math.cos(theta);
      const y = 500 * Math.cos(phi);
      const z = 500 * Math.sin(phi) * Math.sin(theta);
      camera.lookAt(x, y, z);
    }
  }
  /* 鼠标控制相关方法 ------ end */

  /* 气泡弹窗相关 ------ start */
  function showBubbleWindow(hotspot) {
    if (!bubbleWindow) {
      createBubbleWindow();
    }

    // 更新气泡内容
    const content = bubbleWindow.querySelector(".bubble-content");
    content.innerHTML = ""; // 清空之前的内容
    content.appendChild(popupComp);

    // 显示气泡
    bubbleWindow.style.display = "block";

    // 更新气泡位置
    updateBubblePosition();
  }

  function createBubbleWindow() {
    if (bubbleWindow) return bubbleWindow;

    // 创建气泡窗口容器
    bubbleWindow = document.createElement("div");
    bubbleWindow.className = "hotspot-bubble";
    bubbleWindow.style.cssText = `
      position: absolute;
      display: none;
      background: rgba(255, 255, 255, 0.95);
      border-radius: 8px;
      padding: 12px 16px;
      box-shadow: 0 4px 12px rgba(0, 0, 0, 0.3);
      min-width: 200px;
      pointer-events: auto;
      z-index: 1000;
      transform: translateX(-50%);
    `;

    // 创建关闭按钮
    const closeBtn = document.createElement("div");
    closeBtn.innerHTML = "×";
    closeBtn.style.cssText = `
      position: absolute;
      top: 4px;
      right: 8px;
      font-size: 28px;
      color: #999;
      cursor: pointer;
      line-height: 20px;
    `;
    closeBtn.addEventListener("click", function (e) {
      e.stopPropagation();
      hideBubbleWindow();
    });

    // 创建内容区
    const content = document.createElement("div");
    content.className = "bubble-content";
    content.style.cssText = ``;

    // 创建小三角形（指向热点图标）
    const arrow = document.createElement("div");
    arrow.style.cssText = `
      position: absolute;
      bottom: -8px;
      left: 50%;
      transform: translateX(-50%);
      width: 0;
      height: 0;
      border-left: 8px solid transparent;
      border-right: 8px solid transparent;
      border-top: 8px solid rgba(255, 255, 255, 0.95);
    `;

    bubbleWindow.appendChild(closeBtn);
    bubbleWindow.appendChild(content);
    bubbleWindow.appendChild(arrow);
    el.appendChild(bubbleWindow);

    return bubbleWindow;
  }

  /**
   * 隐藏气泡窗口
   */
  function hideBubbleWindow() {
    if (bubbleWindow) {
      bubbleWindow.style.display = "none";
      currentActiveBubble = null;
    }
  }

  /**
   * 更新气泡窗口位置
   */
  function updateBubblePosition() {
    if (
      !bubbleWindow ||
      !currentActiveBubble ||
      bubbleWindow.style.display === "none"
    ) {
      return;
    }

    const vector = currentActiveBubble.position.clone();
    vector.project(camera);

    // 判断是否在视野内
    const isInFront = vector.z < 1;

    if (!isInFront) {
      bubbleWindow.style.display = "none";
      return;
    }

    const x = (vector.x * 0.5 + 0.5) * el.clientWidth;
    const y = (vector.y * -0.5 + 0.5) * el.clientHeight;

    // 气泡显示在热点上方，向上偏移气泡高度+20像素的间距
    const bubbleHeight = bubbleWindow.offsetHeight;
    bubbleWindow.style.left = x + "px";
    bubbleWindow.style.top = y - bubbleHeight - 50 + "px";
    bubbleWindow.style.display = "block";
  }
  /* 气泡弹窗相关 ------ end */

  //渲染
  function render() {
    if (dobj.DeviceOrientationControls == true) {
      if (
        camera.rotation._x == -1.5707963267948966 &&
        camera.rotation._y == 0 &&
        camera.rotation._z == 0
      ) {
        dobj.gyroSport(false);
      } else {
        dobj.gyroSport(true);
      }
      devicecontrol.update();
    }
    renderer.render(scene, camera);
  }

  //创建外部访问接口函数
  this.re = {
    /**
     * 宽高重设
     */
    resizeRendererToDisplaySize: function resizeRendererToDisplaySize(
      width,
      height
    ) {
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      renderer.setSize(width, height, false);
      el.style.width = width + "px";
      el.style.height = height + "px";
      renderer.domElement.style.width = width + "px";
      renderer.domElement.style.height = height + "px";
    },

    /**
     * 全景照片切换函数
     */
    switchPhoto: function switchPhoto(i) {
      return switchPhotoN(i);
    },

    /**
     * 切换体感
     */
    switchGyro: function switchGyro(e) {
      dobj.DeviceOrientationControls = e;
    },

    /**
     * 切换鼠标控制
     */
    seitchMouseController: function seitchMouseController(e) {
      dobj.MouseController = e;
    },

    rebuildPopupComp: function (newComp) {
      popupComp = newComp;
      showBubbleWindow();
    },

    resetPhotoHotspot: function (photo, hotspot) {
      if (photo) {
        switch_before_positions = dobj.photo[0].geoReference;
        dobj.photo = photo;
      }
      if (hotspot) dobj.hotspot = hotspot;
      loadTextureLoader(0);
    },

    /**
     * 地理坐标转三维坐标
     */
    geoTo3D: function (longitude, latitude, altitude) {
      return geoTo3D(
        longitude,
        latitude,
        altitude,
        geoOrigin.longitude,
        geoOrigin.latitude,
        geoOrigin.altitude
      );
    },

    /**
     * 三维坐标转地理坐标
     */
    threeDToGeo: function (x, y, z) {
      const R = 6371000;
      const originLonRad = THREE.MathUtils.degToRad(geoOrigin.longitude);
      const originLatRad = THREE.MathUtils.degToRad(geoOrigin.latitude);

      const deltaLon = x / (R * Math.cos(originLatRad));
      const deltaLat = z / R;

      const longitude =
        geoOrigin.longitude + THREE.MathUtils.radToDeg(deltaLon);
      const latitude = geoOrigin.latitude + THREE.MathUtils.radToDeg(deltaLat);
      const altitude = geoOrigin.altitude + y;

      return { longitude, latitude, altitude };
    },
  };
}
