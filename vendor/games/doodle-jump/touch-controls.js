(() => {
  const canvas = document.getElementById("canvas");
  let steeringPointer = null;

  function updateSteering(event) {
    const bounds = canvas.getBoundingClientRect();
    canvas.dataset.steering = event.clientX < bounds.left + bounds.width / 2 ? "left" : "right";
  }

  function clearSteering() {
    steeringPointer = null;
    delete canvas.dataset.steering;
  }

  canvas.addEventListener("pointerdown", event => {
    if (event.pointerType !== "touch" || steeringPointer !== null) return;
    steeringPointer = event.pointerId;
    try { canvas.setPointerCapture(steeringPointer); } catch (error) {}
    updateSteering(event);
  });

  canvas.addEventListener("pointermove", event => {
    if (event.pointerId === steeringPointer) updateSteering(event);
  });

  for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) {
    canvas.addEventListener(type, event => {
      if (event.pointerId === steeringPointer) clearSteering();
    });
  }

  window.addEventListener("blur", clearSteering);
})();
